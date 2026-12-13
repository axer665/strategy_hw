<?php

declare(strict_types=1);

namespace App\Auth;

final class JwtService
{
    public function __construct(private readonly string $secret)
    {
    }

    public function issue(array $claims, int $ttlSeconds): string
    {
        $now = time();
        $payload = array_merge($claims, [
            'iat' => $now,
            'exp' => $now + $ttlSeconds,
        ]);

        $header = ['alg' => 'HS256', 'typ' => 'JWT'];
        $headerPart = $this->base64UrlEncode(json_encode($header, JSON_UNESCAPED_SLASHES));
        $payloadPart = $this->base64UrlEncode(json_encode($payload, JSON_UNESCAPED_SLASHES));
        $signature = hash_hmac('sha256', $headerPart . '.' . $payloadPart, $this->secret, true);
        $signaturePart = $this->base64UrlEncode($signature);

        return $headerPart . '.' . $payloadPart . '.' . $signaturePart;
    }

    public function decodeAndValidate(string $jwt): array
    {
        $parts = explode('.', $jwt);
        if (count($parts) !== 3) {
            throw new AuthException('Invalid token format', 401);
        }

        [$headerPart, $payloadPart, $signaturePart] = $parts;
        $expected = $this->base64UrlEncode(hash_hmac('sha256', $headerPart . '.' . $payloadPart, $this->secret, true));
        if (!hash_equals($expected, $signaturePart)) {
            throw new AuthException('Invalid token signature', 401);
        }

        $payload = json_decode($this->base64UrlDecode($payloadPart), true);
        if (!is_array($payload)) {
            throw new AuthException('Invalid token payload', 401);
        }

        $exp = isset($payload['exp']) ? (int) $payload['exp'] : 0;
        if ($exp <= time()) {
            throw new AuthException('Token expired', 401);
        }

        return $payload;
    }

    private function base64UrlEncode(string $input): string
    {
        return rtrim(strtr(base64_encode($input), '+/', '-_'), '=');
    }

    private function base64UrlDecode(string $input): string
    {
        $padding = strlen($input) % 4;
        if ($padding > 0) {
            $input .= str_repeat('=', 4 - $padding);
        }

        $decoded = base64_decode(strtr($input, '-_', '+/'), true);
        return $decoded === false ? '' : $decoded;
    }
}
