<?php

declare(strict_types=1);

namespace App\Http;

final class Response
{
    private int $status = 200;
    private array $headers = ['Content-Type' => 'application/json; charset=utf-8'];

    public function status(int $status): self
    {
        $this->status = $status;
        return $this;
    }

    public function header(string $name, string $value): self
    {
        $this->headers[$name] = $value;
        return $this;
    }

    public function json(array $data): never
    {
        $this->send(json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }

    public function text(string $text): never
    {
        $this->header('Content-Type', 'text/plain; charset=utf-8');
        $this->send($text);
    }

    private function send(string|false $payload): never
    {
        http_response_code($this->status);

        foreach ($this->headers as $name => $value) {
            header($name . ': ' . $value);
        }

        echo $payload === false ? '{"error":"Response encoding error"}' : $payload;
        exit;
    }
}
