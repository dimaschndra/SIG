<?php
/**
 * app/controllers/WebGISController.php
 * Controller untuk halaman utama WebGIS & endpoint publik (read-only).
 */
class WebGISController
{
    public static function index(): void
    {
        header('Content-Type: text/html; charset=utf-8');
        require dirname(__DIR__) . DIRECTORY_SEPARATOR . 'views' . DIRECTORY_SEPARATOR . 'home.php';
    }

    public static function health(): void
    {
        $pdo = Database::getConnection();
        AuthController::jsonResponse(200, [
            'status' => 'ok',
            'backend' => 'php-mvc',
            'postgis_configured' => $pdo !== null,
        ]);
    }

    public static function bootstrap(): void
    {
        AuthController::jsonResponse(200, FaskesModel::getBootstrap());
    }

    public static function faskes(): void
    {
        AuthController::jsonResponse(200, ['facilities' => FaskesModel::getAll()]);
    }

    public static function kapasitas(): void
    {
        AuthController::jsonResponse(200, ['capacityHistory' => KapasitasModel::getAll()]);
    }
}
