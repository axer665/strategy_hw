package main

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"strconv"
	"sync/atomic"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
	"github.com/jackc/pgx/v5/pgxpool"
)

type queueMessage struct {
	OfflineStateID string `json:"offline_state_id"`
	RetryCount     int    `json:"retry_count,omitempty"`
}

func main() {
	conf := loadCfg()
	ctx := context.Background()

	engine, err := buildJSEngine(conf.jsRoot)
	if err != nil {
		log.Fatalf("js engine init error: %v", err)
	}

	pool, err := pgxpool.New(ctx, conf.dsn)
	if err != nil {
		log.Fatalf("db connect error: %v", err)
	}
	defer pool.Close()

	queueName := env("RABBITMQ_QUEUE", "offline_state_simulation")
	retryQueueName := env("RABBITMQ_RETRY_QUEUE", "offline_state_simulation_retry")
	dlqName := env("RABBITMQ_DLQ", "offline_state_simulation_dlq")
	retryDelayMs := envInt("RABBITMQ_RETRY_DELAY_MS", 30000)
	maxRetries := envInt("RABBITMQ_MAX_RETRIES", 5)
	healthPort := envInt("HEALTH_PORT", 8081)
	amqpURL := env("RABBITMQ_URL", "amqp://guest:guest@rabbitmq-economic:5672/")

	var lastSuccessUnix int64
	atomic.StoreInt64(&lastSuccessUnix, time.Now().Unix())
	go startHealthServer(healthPort, &lastSuccessUnix)

	log.Printf("offline-sim-consumer started: queue=%s retry_queue=%s dlq=%s", queueName, retryQueueName, dlqName)

	for {
		if err := consumeLoop(ctx, pool, engine, conf, amqpURL, queueName, retryQueueName, dlqName, retryDelayMs, maxRetries, &lastSuccessUnix); err != nil {
			log.Printf("consume loop error: %v", err)
		}
		time.Sleep(3 * time.Second)
	}
}

func consumeLoop(
	ctx context.Context,
	pool *pgxpool.Pool,
	engine *jsEngine,
	conf cfg,
	amqpURL string,
	queueName string,
	retryQueueName string,
	dlqName string,
	retryDelayMs int,
	maxRetries int,
	lastSuccessUnix *int64,
) error {
	conn, err := amqp.Dial(amqpURL)
	if err != nil {
		return err
	}
	defer conn.Close()

	ch, err := conn.Channel()
	if err != nil {
		return err
	}
	defer ch.Close()

	if err := ch.Qos(8, 0, false); err != nil {
		return err
	}

	_, err = ch.QueueDeclare(dlqName, true, false, false, false, nil)
	if err != nil {
		return err
	}

	_, err = ch.QueueDeclare(retryQueueName, true, false, false, false, amqp.Table{
		"x-message-ttl":             int32(retryDelayMs),
		"x-dead-letter-exchange":    "",
		"x-dead-letter-routing-key": queueName,
	})
	if err != nil {
		return err
	}

	_, err = ch.QueueDeclare(queueName, true, false, false, false, nil)
	if err != nil {
		return err
	}

	msgs, err := ch.Consume(queueName, "", false, false, false, false, nil)
	if err != nil {
		return err
	}

	for d := range msgs {
		msg := parseMessage(d.Body)
		id := msg.OfflineStateID
		if id == "" {
			_ = d.Ack(false)
			continue
		}

		if err := processQueueItem(ctx, pool, engine, conf, id); err != nil {
			log.Printf("process id=%s failed retry=%d: %v", id, msg.RetryCount, err)
			nextRetry := msg.RetryCount + 1
			msgBody, _ := json.Marshal(queueMessage{OfflineStateID: id, RetryCount: nextRetry})
			targetQueue := retryQueueName

			if nextRetry > maxRetries {
				targetQueue = dlqName
				_, _ = pool.Exec(ctx, `UPDATE offline_states SET "check" = 0 WHERE id = $1::uuid`, id)
			}

			pubErr := ch.PublishWithContext(
				ctx,
				"",
				targetQueue,
				false,
				false,
				amqp.Publishing{
					ContentType:  "application/json",
					DeliveryMode: amqp.Persistent,
					Body:         msgBody,
				},
			)
			if pubErr != nil {
				log.Printf("requeue id=%s failed: %v", id, pubErr)
			}
			_ = d.Ack(false)
			continue
		}

		atomic.StoreInt64(lastSuccessUnix, time.Now().Unix())
		_ = d.Ack(false)
	}

	return nil
}

func parseMessage(raw []byte) queueMessage {
	var msg queueMessage
	if err := json.Unmarshal(raw, &msg); err == nil && msg.OfflineStateID != "" {
		return msg
	}
	return queueMessage{OfflineStateID: string(raw), RetryCount: 0}
}

func processQueueItem(ctx context.Context, pool *pgxpool.Pool, engine *jsEngine, conf cfg, id string) error {
	var stateTxt string
	var updatedAt time.Time

	err := pool.QueryRow(
		ctx,
		`SELECT state::text, updated_at FROM offline_states WHERE id = $1::uuid AND "check" = 1`,
		id,
	).Scan(&stateTxt, &updatedAt)
	if err != nil {
		return nil
	}

	catchupS := computeCatchupSeconds(time.Now(), updatedAt, conf.maxCatchupSeconds)
	stateRaw := []byte(stateTxt)

	if conf.debugMetrics {
		before := extractMetrics(stateRaw)
		newStateRaw, simErr := engine.runSimulation(stateRaw, catchupS)
		if simErr != nil {
			return simErr
		}
		after := extractMetrics(newStateRaw)
		log.Printf(
			"sim-metrics id=%s catchup_s=%d buildings=%d->%d workers=%d->%d workers_moving=%d->%d lumberjacks_away=%d->%d tasks=%d->%d wood=%.0f->%.0f planks=%.0f->%.0f",
			id,
			catchupS,
			before.Buildings, after.Buildings,
			before.WorkersTotal, after.WorkersTotal,
			before.WorkersMoving, after.WorkersMoving,
			before.LumberjacksAway, after.LumberjacksAway,
			before.TasksTotal, after.TasksTotal,
			before.WoodTotal, after.WoodTotal,
			before.PlanksTotal, after.PlanksTotal,
		)
		_, err = pool.Exec(
			ctx,
			`UPDATE offline_states
			 SET state = $1::jsonb, updated_at = NOW(), last_simulated_at = NOW(), "check" = 2
			 WHERE id = $2::uuid`,
			string(newStateRaw),
			id,
		)
		return err
	}

	newStateRaw, err := engine.runSimulation(stateRaw, catchupS)
	if err != nil {
		return err
	}

	_, err = pool.Exec(
		ctx,
		`UPDATE offline_states
		 SET state = $1::jsonb, updated_at = NOW(), last_simulated_at = NOW(), "check" = 2
		 WHERE id = $2::uuid`,
		string(newStateRaw),
		id,
	)
	return err
}

func startHealthServer(port int, lastSuccessUnix *int64) {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		lagLimitSec := int64(envInt("HEALTH_MAX_IDLE_SECONDS", 7200))
		now := time.Now().Unix()
		last := atomic.LoadInt64(lastSuccessUnix)
		lag := now - last
		ok := lag <= lagLimitSec

		status := http.StatusOK
		if !ok {
			status = http.StatusServiceUnavailable
		}
		w.WriteHeader(status)
		_, _ = w.Write([]byte(`{"ok":` + strconv.FormatBool(ok) + `,"lag_seconds":` + strconv.FormatInt(lag, 10) + `}`))
	})

	addr := ":" + strconv.Itoa(port)
	if err := http.ListenAndServe(addr, mux); err != nil {
		log.Printf("health server error: %v", err)
	}
}
