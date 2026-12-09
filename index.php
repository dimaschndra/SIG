<?php
/**
 * index.php — Front Controller & Router MVC WebGIS Rujukan Kesehatan Kab. Lampung Timur
 * Mendukung:
 *   - PHP Built-in Server : php -S 127.0.0.1:8080 index.php
 *   - Apache / Laragon    : lewat .htaccess
 */

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';

// Izinkan PHP built-in server menyajikan file statis (css/, js/, data/) secara langsung
if (php_sapi_name() === 'cli-server') {
    $staticFile = __DIR__ . str_replace('/', DIRECTORY_SEPARATOR, $uriPath);
    if ($uriPath !== '/' && is_file($staticFile) && pathinfo($staticFile, PATHINFO_EXTENSION) !== 'php') {
        return false;
    }
} else {
    // Normalisasi base path jika dijalankan di subfolder Apache (mis. /WEBGIS atau /SIG)
    $scriptDir = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? ''));
    if ($scriptDir !== '/' && $scriptDir !== '.' && str_starts_with($uriPath, $scriptDir)) {
        $uriPath = substr($uriPath, strlen($scriptDir)) ?: '/';
    }
}

// Dukungan query fallback (?api=/api/...) jika mod_rewrite/.htaccess belum aktif di Apache
if (!empty($_GET['api'])) {
    $uriPath = '/' . ltrim((string) $_GET['api'], '/');
}

require_once __DIR__ . '/app/config/Database.php';
require_once __DIR__ . '/app/models/KapasitasModel.php';
require_once __DIR__ . '/app/models/FaskesModel.php';
require_once __DIR__ . '/app/controllers/AuthController.php';
require_once __DIR__ . '/app/controllers/WebGISController.php';
require_once __DIR__ . '/app/controllers/AdminController.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$readJsonBody = static function (): array {
    $raw = file_get_contents('php://input');
    if (!$raw) {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
};

// Routing MVC
if ($method === 'GET' && ($uriPath === '/' || $uriPath === '/index.php' || $uriPath === '/index.html')) {
    WebGISController::index();
    exit;
}

if ($method === 'GET' && $uriPath === '/api/health') {
    WebGISController::health();
    exit;
}

if ($method === 'GET' && $uriPath === '/api/bootstrap') {
    WebGISController::bootstrap();
    exit;
}

if ($method === 'GET' && $uriPath === '/api/faskes') {
    WebGISController::faskes();
    exit;
}

if ($method === 'GET' && $uriPath === '/api/kapasitas') {
    WebGISController::kapasitas();
    exit;
}

if ($method === 'POST' && $uriPath === '/api/admin/login') {
    AuthController::login($readJsonBody());
    exit;
}

if ($method === 'GET' && $uriPath === '/api/admin/verify') {
    AuthController::verify();
    exit;
}

if ($method === 'POST' && $uriPath === '/api/faskes') {
    AdminController::createFaskes($readJsonBody());
    exit;
}

if ($method === 'PUT' && str_starts_with($uriPath, '/api/faskes/')) {
    $fid = urldecode(substr($uriPath, strlen('/api/faskes/')));
    AdminController::updateFaskes($fid, $readJsonBody());
    exit;
}

if ($method === 'DELETE' && str_starts_with($uriPath, '/api/faskes/')) {
    $fid = urldecode(substr($uriPath, strlen('/api/faskes/')));
    AdminController::deleteFaskes($fid);
    exit;
}

if ($method === 'POST' && $uriPath === '/api/kapasitas') {
    AdminController::upsertKapasitas($readJsonBody());
    exit;
}

if ($method === 'POST' && $uriPath === '/api/kapasitas/batch') {
    AdminController::upsertKapasitasBatch($readJsonBody());
    exit;
}

AuthController::jsonResponse(404, ['error' => 'Endpoint tidak ditemukan.']);
