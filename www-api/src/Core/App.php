<?php

declare(strict_types=1);

namespace App\Core;

use App\Http\Request;
use App\Http\Response;
use App\Middleware\CallableMiddleware;
use App\Middleware\MiddlewareInterface;
use App\Routing\Route;
use App\Routing\RouteGroup;

final class App
{
    private array $routes = [];
    private array $middlewares = [];

    public function get(string $pattern, callable $handler): Route
    {
        return $this->registerRoute('GET', $pattern, $handler);
    }

    public function post(string $pattern, callable $handler): Route
    {
        return $this->registerRoute('POST', $pattern, $handler);
    }

    public function put(string $pattern, callable $handler): Route
    {
        return $this->registerRoute('PUT', $pattern, $handler);
    }

    public function delete(string $pattern, callable $handler): Route
    {
        return $this->registerRoute('DELETE', $pattern, $handler);
    }

    public function use(MiddlewareInterface|callable $middleware): void
    {
        $this->middlewares[] = $this->normalizeMiddleware($middleware);
    }

    public function group(string $prefix, callable $callback): void
    {
        $group = new RouteGroup($this, $this->normalizePrefix($prefix));
        $callback($group);
    }

    public function run(): never
    {
        $request = $this->buildRequest();
        $response = new Response();

        foreach ($this->routes as $route) {
            $params = $route->match($request->method, $request->path);
            if ($params === false) {
                continue;
            }

            $middlewares = array_merge($this->middlewares, $route->getMiddlewares());
            foreach ($middlewares as $middleware) {
                if ($middleware->handle($request, $response) === false) {
                    $response->status(403)->json(['error' => 'Blocked by middleware']);
                }
            }

            $route->run($request, $response, $params);
            $response->status(204)->text('');
        }

        $response->status(404)->json([
            'error' => 'Route not found',
            'method' => $request->method,
            'path' => $request->path,
        ]);
    }

    public function registerRoute(string $method, string $pattern, callable $handler): Route
    {
        $route = new Route(strtoupper($method), $pattern, $handler);
        $this->routes[] = $route;
        return $route;
    }

    private function buildRequest(): Request
    {
        $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
        $query = $_GET;
        $headers = function_exists('getallheaders') ? getallheaders() : [];
        $rawBody = file_get_contents('php://input') ?: '';
        $body = $this->parseBody($rawBody, $headers);

        return new Request($method, $path, $query, $headers, $rawBody, $body);
    }

    private function parseBody(string $rawBody, array $headers): mixed
    {
        if ($rawBody === '') {
            return [];
        }

        $contentType = '';
        foreach ($headers as $name => $value) {
            if (strtolower($name) === 'content-type') {
                $contentType = strtolower(trim(explode(';', $value)[0]));
                break;
            }
        }

        if ($contentType === 'application/json') {
            $decoded = json_decode($rawBody, true);
            return is_array($decoded) ? $decoded : ['_raw' => $rawBody];
        }

        if ($contentType === 'application/x-www-form-urlencoded') {
            parse_str($rawBody, $parsed);
            return $parsed;
        }

        return ['_raw' => $rawBody];
    }

    private function normalizeMiddleware(MiddlewareInterface|callable $middleware): MiddlewareInterface
    {
        return $middleware instanceof MiddlewareInterface
            ? $middleware
            : new CallableMiddleware($middleware);
    }

    private function normalizePrefix(string $prefix): string
    {
        if ($prefix === '') {
            return '';
        }

        return '/' . trim($prefix, '/');
    }
}
