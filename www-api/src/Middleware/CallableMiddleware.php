<?php

declare(strict_types=1);

namespace App\Middleware;

use App\Http\Request;
use App\Http\Response;

final class CallableMiddleware implements MiddlewareInterface
{
    private \Closure $handler;

    public function __construct(callable $handler)
    {
        $this->handler = \Closure::fromCallable($handler);
    }

    public function handle(Request $request, Response $response): bool
    {
        return (bool) ($this->handler)($request, $response);
    }
}
