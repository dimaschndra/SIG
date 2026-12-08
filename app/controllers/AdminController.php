<?php
/**
 * app/controllers/AdminController.php
 * Controller terlindungi token Admin untuk CRUD Faskes & UPSERT Time Series Kapasitas.
 */
class AdminController
{
    public static function createFaskes(array $body): void
    {
        if (!AuthController::requireAdminAuth()) {
            return;
        }
        try {
            $res = FaskesModel::upsert($body);
            AuthController::jsonResponse(201, $res);
        } catch (Throwable $e) {
            AuthController::jsonResponse(400, ['error' => $e->getMessage()]);
        }
    }

    public static function updateFaskes(string $id, array $body): void
    {
        if (!AuthController::requireAdminAuth()) {
            return;
        }
        try {
            $res = FaskesModel::upsert($body, $id);
            AuthController::jsonResponse(200, $res);
        } catch (Throwable $e) {
            AuthController::jsonResponse(400, ['error' => $e->getMessage()]);
        }
    }

    public static function deleteFaskes(string $id): void
    {
        if (!AuthController::requireAdminAuth()) {
            return;
        }
        try {
            $res = FaskesModel::delete($id);
            AuthController::jsonResponse(200, $res);
        } catch (Throwable $e) {
            AuthController::jsonResponse(400, ['error' => $e->getMessage()]);
        }
    }

    public static function upsertKapasitas(array $body): void
    {
        if (!AuthController::requireAdminAuth()) {
            return;
        }
        try {
            $res = KapasitasModel::upsertBatch([$body]);
            AuthController::jsonResponse(200, $res);
        } catch (Throwable $e) {
            AuthController::jsonResponse(400, ['error' => $e->getMessage()]);
        }
    }

    public static function upsertKapasitasBatch(array $body): void
    {
        if (!AuthController::requireAdminAuth()) {
            return;
        }
        try {
            $records = $body['records'] ?? [];
            $res = KapasitasModel::upsertBatch(is_array($records) ? $records : []);
            AuthController::jsonResponse(200, $res);
        } catch (Throwable $e) {
            AuthController::jsonResponse(400, ['error' => $e->getMessage()]);
        }
    }
}
