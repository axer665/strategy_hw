<?php

declare(strict_types=1);

namespace App\Auth;

use App\Database\Db;
use App\Http\Request;
use PDO;

final class AuthService
{
    private PDO $db;
    private JwtService $jwt;
    private int $accessTtl = 900; // 15 minutes
    private int $refreshTtl = 2592000; // 30 days

    public function __construct()
    {
        $this->db = Db::connection();
        $secret = getenv('JWT_SECRET') ?: 'dev-secret-change-me';
        $this->jwt = new JwtService($secret);
    }

    public function register(string $email, string $password): array
    {
        $email = strtolower(trim($email));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new AuthException('Invalid email', 422);
        }
        if (strlen($password) < 8) {
            throw new AuthException('Password must be at least 8 characters', 422);
        }

        $existsStmt = $this->db->prepare('SELECT 1 FROM users WHERE email = :email');
        $existsStmt->execute(['email' => $email]);
        if ($existsStmt->fetchColumn()) {
            throw new AuthException('User already exists', 409);
        }

        $passwordHash = password_hash($password, PASSWORD_BCRYPT);
        $stmt = $this->db->prepare(
            'INSERT INTO users (email, password_hash) VALUES (:email, :password_hash)
             RETURNING id, email, created_at'
        );
        $stmt->execute([
            'email' => $email,
            'password_hash' => $passwordHash,
        ]);

        $user = $stmt->fetch();
        if (!is_array($user)) {
            throw new AuthException('Could not create user', 500);
        }

        return $this->issueTokens((string) $user['id'], (string) $user['email']);
    }

    public function login(string $email, string $password): array
    {
        $email = strtolower(trim($email));
        $stmt = $this->db->prepare(
            'SELECT id, email, password_hash, is_active
             FROM users
             WHERE email = :email
             LIMIT 1'
        );
        $stmt->execute(['email' => $email]);
        $user = $stmt->fetch();

        if (!is_array($user) || !password_verify($password, (string) $user['password_hash'])) {
            throw new AuthException('Invalid credentials', 401);
        }
        if (!(bool) $user['is_active']) {
            throw new AuthException('User is inactive', 403);
        }

        $this->db->prepare('UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = :id')
            ->execute(['id' => $user['id']]);

        return $this->issueTokens((string) $user['id'], (string) $user['email']);
    }

    public function refresh(string $refreshToken): array
    {
        $tokenHash = hash('sha256', $refreshToken);
        $stmt = $this->db->prepare(
            'SELECT rt.id, rt.user_id, u.email
             FROM refresh_tokens rt
             JOIN users u ON u.id = rt.user_id
             WHERE rt.token_hash = :token_hash
               AND rt.revoked_at IS NULL
               AND rt.expires_at > NOW()
             LIMIT 1'
        );
        $stmt->execute(['token_hash' => $tokenHash]);
        $row = $stmt->fetch();

        if (!is_array($row)) {
            throw new AuthException('Invalid refresh token', 401);
        }

        $this->db->prepare('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = :id')
            ->execute(['id' => $row['id']]);

        return $this->issueTokens((string) $row['user_id'], (string) $row['email']);
    }

    public function currentUserFromRequest(Request $request): array
    {
        $token = $this->extractBearerToken($request);
        $payload = $this->jwt->decodeAndValidate($token);
        $jti = (string) ($payload['jti'] ?? '');
        $userId = (string) ($payload['sub'] ?? '');

        if ($jti === '' || $userId === '') {
            throw new AuthException('Invalid token payload', 401);
        }

        $stmt = $this->db->prepare(
            'SELECT at.id
             FROM access_tokens at
             WHERE at.id = :jti
               AND at.user_id = :user_id
               AND at.revoked_at IS NULL
               AND at.expires_at > NOW()
             LIMIT 1'
        );
        $stmt->execute([
            'jti' => $jti,
            'user_id' => $userId,
        ]);

        if (!$stmt->fetchColumn()) {
            throw new AuthException('Token revoked', 401);
        }

        $userStmt = $this->db->prepare(
            'SELECT id, email, is_active, email_verified_at, created_at, last_login_at
             FROM users
             WHERE id = :id
             LIMIT 1'
        );
        $userStmt->execute(['id' => $userId]);
        $user = $userStmt->fetch();
        if (!is_array($user)) {
            throw new AuthException('User not found', 404);
        }

        return $user;
    }

    /**
     * @return list<string>
     */
    public function roleCodesForUserId(string $userId): array
    {
        $stmt = $this->db->prepare(
            'SELECT r.code
             FROM user_roles ur
             INNER JOIN roles r ON r.id = ur.role_id
             WHERE ur.user_id = :user_id
             ORDER BY r.code'
        );
        $stmt->execute(['user_id' => $userId]);
        $codes = $stmt->fetchAll(PDO::FETCH_COLUMN, 0);
        if (!is_array($codes)) {
            return [];
        }

        $out = [];
        foreach ($codes as $c) {
            if (is_string($c) && $c !== '') {
                $out[] = $c;
            }
        }

        return $out;
    }

    public function logout(Request $request): void
    {
        $token = $this->extractBearerToken($request);
        $payload = $this->jwt->decodeAndValidate($token);
        $jti = (string) ($payload['jti'] ?? '');

        if ($jti !== '') {
            $this->db->prepare('UPDATE access_tokens SET revoked_at = NOW() WHERE id = :id AND revoked_at IS NULL')
                ->execute(['id' => $jti]);
        }
    }

    private function issueTokens(string $userId, string $email): array
    {
        $jti = $this->uuidV4();
        $roleCodes = $this->roleCodesForUserId($userId);
        $accessToken = $this->jwt->issue(
            [
                'sub' => $userId,
                'email' => $email,
                'jti' => $jti,
                'roles' => $roleCodes,
            ],
            $this->accessTtl
        );

        $accessHash = hash('sha256', $accessToken);
        $accessStmt = $this->db->prepare(
            'INSERT INTO access_tokens (id, user_id, token_hash, expires_at)
             VALUES (:id, :user_id, :token_hash, NOW() + (:ttl || \' seconds\')::interval)'
        );
        $accessStmt->execute([
            'id' => $jti,
            'user_id' => $userId,
            'token_hash' => $accessHash,
            'ttl' => (string) $this->accessTtl,
        ]);

        $refreshRaw = bin2hex(random_bytes(32));
        $refreshHash = hash('sha256', $refreshRaw);
        $refreshStmt = $this->db->prepare(
            'INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
             VALUES (:user_id, :token_hash, NOW() + (:ttl || \' seconds\')::interval)
             RETURNING id'
        );
        $refreshStmt->execute([
            'user_id' => $userId,
            'token_hash' => $refreshHash,
            'ttl' => (string) $this->refreshTtl,
        ]);

        return [
            'token_type' => 'Bearer',
            'access_token' => $accessToken,
            'access_expires_in' => $this->accessTtl,
            'refresh_token' => $refreshRaw,
            'refresh_expires_in' => $this->refreshTtl,
            'user' => [
                'id' => $userId,
                'email' => $email,
                'roles' => $roleCodes,
            ],
        ];
    }

    private function extractBearerToken(Request $request): string
    {
        $authHeader = '';
        foreach ($request->headers as $name => $value) {
            if (strtolower($name) === 'authorization') {
                $authHeader = is_string($value) ? $value : '';
                break;
            }
        }

        if ($authHeader === '' || !str_starts_with(strtolower($authHeader), 'bearer ')) {
            throw new AuthException('Missing bearer token', 401);
        }

        $token = trim(substr($authHeader, 7));
        if ($token === '') {
            throw new AuthException('Empty bearer token', 401);
        }

        return $token;
    }

    private function uuidV4(): string
    {
        $data = random_bytes(16);
        $data[6] = chr((ord($data[6]) & 0x0f) | 0x40);
        $data[8] = chr((ord($data[8]) & 0x3f) | 0x80);

        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
    }
}
