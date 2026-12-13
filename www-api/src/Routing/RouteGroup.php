<?php

declare(strict_types=1);

namespace App\Routing;

use App\Core\App;
use App\Middleware\MiddlewareInterface;

final class RouteGroup
{
    private array $middlewares = [];

    public function __construct(
        private readonly App $app,
        private readonly string $prefix
    ) {
    }

    public function middleware(MiddlewareInterface|callable $middleware): self
    {
        $this->middlewares[] = $middleware;
        return $this;
    }

    public function get(string $pattern, callable $handler): Route
    {
        return $this->register('GET', $pattern, $handler);
    }

    public function post(string $pattern, callable $handler): Route
    {
        return $this->register('POST', $pattern, $handler);
    }

    public function put(string $pattern, callable $handler): Route
    {
        return $this->register('PUT', $pattern, $handler);
    }

    public function delete(string $pattern, callable $handler): Route
    {
        return $this->register('DELETE', $pattern, $handler);
    }

    private function register(string $method, string $pattern, callable $handler): Route
    {
        $route = $this->app->registerRoute($method, $this->prefix . $pattern, $handler);
        $route->middlewares($this->middlewares);
        return $route;
    }
}
