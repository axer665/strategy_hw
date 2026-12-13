const http = require('http');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const port = Number(process.env.PORT || 3000);
const apiBaseUrl = process.env.API_BASE_URL || 'http://nginx-api';
const internalSecret = process.env.INTERNAL_API_SECRET || '';

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, service: 'wss-economic' }));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

const wss = new WebSocketServer({ server, path: '/' });

const clients = new Map();

function safeJsonParse(data) {
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

async function saveOfflineState(client, reason) {
  if (!client || !client.latestState) {
    return;
  }

  try {
    const payload = {
      session_id: client.sessionId,
      user_id: client.userId || null,
      state: client.latestState,
      reason,
      disconnected_at: new Date().toISOString()
    };

    const response = await fetch(`${apiBaseUrl}/internal/offline-state`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Secret': internalSecret
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const text = await response.text();
      console.error('Failed to save state:', response.status, text);
    }
  } catch (error) {
    console.error('Error while saving state:', error);
  }
}

wss.on('connection', (ws) => {
  const sessionId = crypto.randomUUID();
  const client = {
    sessionId,
    userId: null,
    latestState: null,
    connectedAt: Date.now(),
    lastSeenAt: Date.now()
  };

  clients.set(ws, client);
  ws.send(JSON.stringify({ type: 'connected', session_id: sessionId }));

  ws.on('message', async (rawMessage) => {
    const message = safeJsonParse(rawMessage.toString());
    if (!message || typeof message !== 'object') {
      return;
    }

    client.lastSeenAt = Date.now();

    if (message.type === 'hello') {
      if (typeof message.user_id === 'string' && message.user_id.length > 0) {
        client.userId = message.user_id;
      }
      return;
    }

    if (message.type === 'state') {
      client.latestState = message.payload || {};
      return;
    }

    if (message.type === 'save_now') {
      if (message.payload) {
        client.latestState = message.payload;
      }
      await saveOfflineState(client, 'save_now');
      return;
    }
  });

  ws.on('close', async () => {
    clients.delete(ws);
    await saveOfflineState(client, 'socket_close');
  });

  ws.on('error', async () => {
    clients.delete(ws);
    await saveOfflineState(client, 'socket_error');
  });
});

setInterval(() => {
  for (const [ws] of clients) {
    if (ws.readyState !== ws.OPEN) {
      clients.delete(ws);
      continue;
    }
    ws.ping();
  }
}, 30000);

server.listen(port, () => {
  console.log(`WSS service listening on ${port}`);
});
