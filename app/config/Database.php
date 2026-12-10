<?php
/**
 * app/config/Database.php
 * Konfigurasi koneksi PostgreSQL (PDO_PGSQL) & Auth Admin.
 */
class Database
{
    private static ?PDO $pdo = null;
    private static ?bool $hasPostgis = null;

    public static function getConnection(): ?PDO
    {
        if (self::$pdo !== null) {
            return self::$pdo;
        }

        $dbUrl = getenv('DATABASE_URL') ?: 'postgresql://postgres:1221@127.0.0.1:5432/webgis_rujukan';
        $parts = parse_url($dbUrl);
        if (!$parts || empty($parts['host'])) {
            return null;
        }

        $host = $parts['host'];
        $port = $parts['port'] ?? 5432;
        $dbname = ltrim($parts['path'] ?? '/webgis_rujukan', '/');
        $user = isset($parts['user']) ? urldecode($parts['user']) : 'postgres';
        $pass = isset($parts['pass']) ? urldecode($parts['pass']) : '';

        $queryParams = [];
        if (!empty($parts['query'])) {
            parse_str($parts['query'], $queryParams);
        }
        $sslmode = $queryParams['sslmode'] ?? (str_contains($host, 'neon.tech') ? 'require' : '');

        try {
            $dsn = "pgsql:host={$host};port={$port};dbname={$dbname}" . ($sslmode !== '' ? ";sslmode={$sslmode}" : '');
            self::$pdo = new PDO($dsn, $user, $pass, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            ]);
            return self::$pdo;
        } catch (Throwable $e) {
            return null;
        }
    }

    public static function hasPostGIS(PDO $pdo): bool
    {
        if (self::$hasPostgis !== null) {
            return self::$hasPostgis;
        }
        try {
            $stmt = $pdo->query("SELECT 1 FROM pg_available_extensions WHERE name = 'postgis'");
            self::$hasPostgis = (bool) $stmt->fetchColumn();
        } catch (Throwable $e) {
            self::$hasPostgis = false;
        }
        return self::$hasPostgis;
    }

    public static function dataDir(): string
    {
        return dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'data';
    }

    public static function adminUser(): string
    {
        return getenv('ADMIN_USER') ?: 'admin';
    }

    public static function adminPasswordHash(): string
    {
        $envHash = getenv('ADMIN_PASSWORD_HASH');
        if ($envHash) {
            return $envHash;
        }
        $plain = getenv('ADMIN_PASSWORD') ?: 'adminlamtim2025';
        return hash('sha256', $plain);
    }

    public static function adminSecret(): string
    {
        $secret = getenv('ADMIN_SECRET');
        if ($secret) {
            return $secret;
        }
        // Simpan secret lokal di temp agar konsisten antar-request PHP
        $secretFile = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'webgis_lamtim_hmac.key';
        if (is_file($secretFile)) {
            $val = trim((string) file_get_contents($secretFile));
            if ($val !== '') {
                return $val;
            }
        }
        $generated = bin2hex(random_bytes(32));
        @file_put_contents($secretFile, $generated);
        return $generated;
    }
}
