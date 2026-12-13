FROM golang:1.22-alpine AS builder

WORKDIR /app
COPY go.mod ./
COPY go.sum ./
RUN go mod download
COPY . ./
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o /bin/offline-sim-worker ./main_rabbit.go ./main.go

FROM alpine:3.20
RUN adduser -D -u 10001 appuser
USER appuser
COPY --from=builder /bin/offline-sim-worker /usr/local/bin/offline-sim-worker
ENTRYPOINT ["/usr/local/bin/offline-sim-worker"]
