<?php
/**
 * app/controllers/AuthController.php
 * Mengelola autentikasi Admin berbasis token HMAC-SHA256 dan rate limiting.
 */
class AuthController
{
    private const TOKEN_TTL = 7200;

    private static function rateLimitFile(): string
    {
        return sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'webgis_login_attempts.json';
    }

    private static function loadAttempts(): array
    {
        $file = self::rateLimitFile();
        if (!is_file($file)) {
            return [];
        }
        return json_decode((string) file_get_contents($file), true) ?: [];
    }

    private static function saveAttempts(array $data): void
    {
        @file_put_contents(self::rateLimitFile(), json_encode($data));
    }

    private static function checkRateLimit(string $ip): bool
    {
        $now = time();
        $all = self::loadAttempts();
        $recent = array_values(array_filter($all[$ip] ?? [], fn($t) => ($now - $t) < 300));
        $all[$ip] = $recent;
        self::saveAttempts($all);
        return count($recent) < 5;
    }

    private static function recordFailed(string $ip): void
    {
        $now = time();
        $all = self::loadAttempts();
        $recent = array_values(array_filter($all[$ip] ?? [], fn($t) => ($now - $t) < 300));
        $recent[] = $now;
        $all[$ip] = $recent;
        self::saveAttempts($all);
    }

    private static function clearFailed(string $ip): void
    {
        $all = self::loadAttempts();
        unset($all[$ip]);
        self::saveAttempts($all);
    }

    public static function createToken(string $username): string
    {
        $payload = ['sub' => $username, 'exp' => time() + self::TOKEN_TTL];
        $b64 = rtrim(strtr(base64_encode((string) json_encode($payload)), '+/', '-_'), '=');
        $sig = hash_hmac('sha256', $b64, Database::adminSecret());
        return "{$b64}.{$sig}";
    }

    public static function verifyToken(string $token): ?array
    {
        if ($token === '' || !str_contains($token, '.')) {
            return null;
        }
        [$b64, $sig] = explode('.', $token, 2);
        $expected = hash_hmac('sha256', $b64, Database::adminSecret());
        if (!hash_equals($expected, $sig)) {
            return null;
        }
        $padded = $b64 . str_repeat('=', (4 - strlen($b64) % 4) % 4);
        $payload = json_decode((string) base64_decode(strtr($padded, '-_', '+/')), true);
        if (!$payload || (int) ($payload['exp'] ?? 0) < time()) {
            return null;
        }
        return $payload;
    }

    public static function getBearerToken(): string
    {
        $auth = $_SERVER['HTTP_AUTHORIZATION']
            ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
            ?? '';
        if ($auth === '' && function_exists('apache_request_headers')) {
            $headers = apache_request_headers();
            $auth = $headers['Authorization'] ?? $headers['authorization'] ?? '';
        }
        if (str_starts_with($auth, 'Bearer ')) {
            return trim(substr($auth, 7));
        }
        return '';
    }

    public static function requireAdminAuth(): ?array
    {
        $payload = self::verifyToken(self::getBearerToken());
        if (!$payload) {
            self::jsonResponse(401, ['error' => 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.']);
            return null;
        }
        return $payload;
    }

    public static function login(array $body): void
    {
        $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
        if (!self::checkRateLimit($ip)) {
            self::jsonResponse(429, ['error' => 'Terlalu banyak percobaan login gagal. Coba lagi dalam 5 menit.']);
            return;
        }

        $username = trim((string) ($body['username'] ?? ''));
        $password = (string) ($body['password'] ?? '');
        $validUser = hash_equals(Database::adminUser(), $username);
        $validPass = hash_equals(Database::adminPasswordHash(), hash('sha256', $password));

        if (!$validUser || !$validPass) {
            self::recordFailed($ip);
            self::jsonResponse(401, ['error' => 'Username atau password admin salah.']);
            return;
        }

        self::clearFailed($ip);
        $token = self::createToken(Database::adminUser());
        self::jsonResponse(200, [
            'token' => $token,
            'expiresIn' => self::TOKEN_TTL,
            'username' => Database::adminUser(),
        ]);
    }

    public static function verify(): void
    {
        $payload = self::requireAdminAuth();
        if ($payload) {
            self::jsonResponse(200, ['authenticated' => true, 'username' => $payload['sub'] ?? 'admin']);
        }
    }

    public static function jsonResponse(int $status, array $payload): void
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    }
}
