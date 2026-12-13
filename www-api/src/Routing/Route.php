<?php

declare(strict_types=1);

namespace App\Routing;

use App\Http\Request;
use App\Http\Response;
use App\Middleware\CallableMiddleware;
use App\Middleware\MiddlewareInterface;

final class Route
{
    private string $regex;
    private array $params = [];
    private array $middlewares = [];
    private \Closure $handler;

    public function __construct(
        public readonly string $method,
        public readonly string $pattern,
        callable $handler
    ) {
        $this->handler = \Closure::fromCallable($handler);
        $this->compilePattern();
    }

    public function middleware(MiddlewareInterface|callable $middleware): self
    {
        $this->middlewares[] = $middleware instanceof MiddlewareInterface
            ? $middleware
            : new CallableMiddleware($middleware);

        return $this;
    }

    public function middlewares(array $middlewares): self
    {
        foreach ($middlewares as $middleware) {
            $this->middleware($middleware);
        }

        return $this;
    }

    public function getMiddlewares(): array
    {
        return $this->middlewares;
    }

    public function match(string $method, string $path): array|false
    {
        if ($this->method !== $method) {
            return false;
        }

        if (preg_match($this->regex, $path, $matches) !== 1) {
            return false;
        }

        $params = [];
        foreach ($this->params as $paramName) {
            $params[$paramName] = $matches[$paramName] ?? null;
        }

        return $params;
    }

    public function run(Request $request, Response $response, array $params): void
    {
        ($this->handler)($request, $response, $params);
    }

    private function compilePattern(): void
    {
        $regex = preg_replace_callback('/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/', function ($match): string {
            $this->params[] = $match[1];
            return '(?<' . $match[1] . '>[^/]+)';
        }, $this->pattern);

        $this->regex = '#^' . $regex . '$#';
    }
}
