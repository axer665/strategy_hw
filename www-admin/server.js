'use strict';

const express = require('express');
const path = require('path');
const { Pool } = require('pg');

const PORT = Number(process.env.PORT || 3000);
const ADMIN_TOKEN = (process.env.ADMIN_TOKEN || '').trim();
const WORKER_HEALTH_URL =
  process.env.WORKER_HEALTH_URL || 'http://offline-sim-economic:8081/health';
const RABBITMQ_MANAGEMENT_URL =
  process.env.RABBITMQ_MANAGEMENT_URL || 'http://rabbitmq-economic:15672';
const RABBITMQ_USER = process.env.RABBITMQ_USER || 'guest';
const RABBITMQ_PASSWORD = process.env.RABBITMQ_PASSWORD || 'guest';
const QUEUE_MAIN = process.env.RABBITMQ_QUEUE || 'offline_state_simulation';
const QUEUE_RETRY =
  process.env.RABBITMQ_RETRY_QUEUE || 'offline_state_simulation_retry';
const QUEUE_DLQ =
  process.env.RABBITMQ_DLQ || 'offline_state_simulation_dlq';
const RABBITMQ_UI_PUBLIC_URL =
  process.env.RABBITMQ_UI_PUBLIC_URL || 'http://localhost:15673';

const pool = new Pool({
  host: process.env.DB_HOST || 'postgres-economic',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_DATABASE || 'api_db',
  user: process.env.DB_USERNAME || 'api_user',
  password: process.env.DB_PASSWORD || 'api_password',
  max: 4,
});

const app = express();
app.disable('x-powered-by');

function requireAdmin(req, res, next) {
  if (!ADMIN_TOKEN) {
    return next();
  }
  const header = req.get('x-admin-token') || '';
  if (header !== ADMIN_TOKEN) {
    return res.status(401).json({ error: 'Unauthorized', hint: 'Set X-Admin-Token' });
  }
  next();
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

async function fetchRabbitQueue(vhostEncoded, name) {
  const base = RABBITMQ_MANAGEMENT_URL.replace(/\/$/, '');
  const url = `${base}/api/queues/${vhostEncoded}/${encodeURIComponent(name)}`;
  const auth = Buffer.from(
    `${RABBITMQ_USER}:${RABBITMQ_PASSWORD}`,
    'utf8'
  ).toString('base64');
  try {
    const data = await fetchJson(url, {
      headers: { Authorization: `Basic ${auth}` },
    });
    return {
      name,
      messages: data.messages ?? null,
      messages_ready: data.messages_ready ?? null,
      messages_unacknowledged: data.messages_unacknowledged ?? null,
      error: null,
    };
  } catch (e) {
    return {
      name,
      messages: null,
      messages_ready: null,
      messages_unacknowledged: null,
      error: e.message || String(e),
    };
  }
}

async function getWorkerHealth() {
  try {
    const res = await fetch(WORKER_HEALTH_URL, {
      headers: { Accept: 'application/json' },
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { _raw: text };
    }
    if (res.status !== 200 && res.status !== 503) {
      throw new Error(`HTTP ${res.status}`);
    }
    return { ok: true, httpStatus: res.status, data, error: null };
  } catch (e) {
    return {
      ok: false,
      httpStatus: null,
      data: null,
      error: e.message || String(e),
    };
  }
}

async function getOfflineStateStats() {
  try {
    const r = await pool.query(
      `SELECT COALESCE("check", -1) AS status, COUNT(*)::int AS cnt
       FROM offline_states
       GROUP BY "check"
       ORDER BY status`
    );
    const byCheck = {};
    for (const row of r.rows) {
      byCheck[String(row.status)] = row.cnt;
    }
    const total = await pool.query(
      'SELECT COUNT(*)::int AS c FROM offline_states'
    );
    return {
      ok: true,
      byCheck,
      total: total.rows[0]?.c ?? 0,
      error: null,
    };
  } catch (e) {
    return {
      ok: false,
      byCheck: null,
      total: null,
      error: e.message || String(e),
    };
  }
}

app.get('/api/ops/summary', requireAdmin, async (req, res) => {
  const vhost = encodeURIComponent('/');
  const [health, mainQ, retryQ, dlqQ, dbStats] = await Promise.all([
    getWorkerHealth(),
    fetchRabbitQueue(vhost, QUEUE_MAIN),
    fetchRabbitQueue(vhost, QUEUE_RETRY),
    fetchRabbitQueue(vhost, QUEUE_DLQ),
    getOfflineStateStats(),
  ]);

  res.json({
    time: new Date().toISOString(),
    auth_required: Boolean(ADMIN_TOKEN),
    worker_health: health,
    queues: {
      main: mainQ,
      retry: retryQ,
      dlq: dlqQ,
    },
    offline_states: dbStats,
    links: {
      rabbitmq_ui: RABBITMQ_UI_PUBLIC_URL,
    },
  });
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`www-admin listening on ${PORT}`);
});
