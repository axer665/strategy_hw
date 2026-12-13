<?php

declare(strict_types=1);

namespace App\Middleware;

use App\Http\Request;
use App\Http\Response;

final class RequireApiKeyMiddleware implements MiddlewareInterface
{
    public function handle(Request $request, Response $response): bool
    {
        if ($request->path === '/health') {
            return true;
        }

        $apiKey = $this->header($request->headers, 'X-API-Key');
        return $apiKey === 'secret';
    }

    private function header(array $headers, string $name): ?string
    {
        foreach ($headers as $headerName => $value) {
            if (strtolower($headerName) === strtolower($name)) {
                return is_string($value) ? $value : null;
            }
        }

        return null;
    }
}
