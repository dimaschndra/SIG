<?php
/**
 * app/models/KapasitasModel.php
 * Model untuk riwayat_kapasitas_faskes (PostgreSQL + fallback CSV).
 */
class KapasitasModel
{
    private const CSV_FIELDS = [
        'id_faskes', 'nama_faskes', 'tahun', 'tempat_tidur_total',
        'bor_persen', 'jumlah_spesialis', 'ringkasan_kapasitas', 'sumber_data', 'catatan',
    ];

    public static function loadCsv(string $filename): array
    {
        $path = Database::dataDir() . DIRECTORY_SEPARATOR . $filename;
        if (!is_file($path)) {
            return [];
        }
        $fh = fopen($path, 'r');
        if (!$fh) {
            return [];
        }
        $headers = fgetcsv($fh);
        if (!$headers) {
            fclose($fh);
            return [];
        }
        $headers[0] = preg_replace('/^\xEF\xBB\xBF/', '', $headers[0]);
        $rows = [];
        while (($row = fgetcsv($fh)) !== false) {
            if (count($row) === 1 && ($row[0] === null || trim($row[0]) === '')) {
                continue;
            }
            $assoc = [];
            foreach ($headers as $i => $h) {
                $assoc[$h] = $row[$i] ?? '';
            }
            $rows[] = $assoc;
        }
        fclose($fh);
        return $rows;
    }

    public static function saveCsv(string $filename, array $fields, array $rows): void
    {
        $path = Database::dataDir() . DIRECTORY_SEPARATOR . $filename;
        $fh = fopen($path, 'w');
        fwrite($fh, "\xEF\xBB\xBF");
        fputcsv($fh, $fields);
        foreach ($rows as $r) {
            $line = [];
            foreach ($fields as $f) {
                $line[] = $r[$f] ?? '';
            }
            fputcsv($fh, $line);
        }
        fclose($fh);
    }

    public static function getAll(): array
    {
        $pdo = Database::getConnection();
        if ($pdo) {
            try {
                $stmt = $pdo->query("
                    SELECT rk.id_faskes, f.nama_faskes, rk.tahun, rk.tempat_tidur_total,
                           rk.bor_persen, rk.jumlah_spesialis, rk.ringkasan_kapasitas,
                           rk.sumber_data, rk.catatan
                    FROM riwayat_kapasitas_faskes rk
                    JOIN faskes f ON f.id_faskes = rk.id_faskes
                    ORDER BY rk.tahun DESC, f.nama_faskes ASC
                ");
                $out = [];
                foreach ($stmt->fetchAll() as $r) {
                    $out[] = [
                        'id_faskes' => $r['id_faskes'],
                        'nama_faskes' => $r['nama_faskes'],
                        'tahun' => (string) $r['tahun'],
                        'tempat_tidur_total' => $r['tempat_tidur_total'] === null ? '' : (string) $r['tempat_tidur_total'],
                        'bor_persen' => $r['bor_persen'] === null ? '' : (string) ((float) $r['bor_persen']),
                        'jumlah_spesialis' => $r['jumlah_spesialis'] === null ? '' : (string) $r['jumlah_spesialis'],
                        'ringkasan_kapasitas' => $r['ringkasan_kapasitas'] ?? '',
                        'sumber_data' => $r['sumber_data'] ?? '',
                        'catatan' => $r['catatan'] ?? '',
                    ];
                }
                return $out;
            } catch (Throwable $e) {
                // fallback ke CSV
            }
        }
        return self::loadCsv('riwayat_kapasitas_faskes.csv');
    }

    public static function upsertBatch(array $records): array
    {
        if (empty($records)) {
            throw new InvalidArgumentException('Tidak ada baris kapasitas yang dikirim.');
        }

        $cleaned = [];
        foreach ($records as $rec) {
            $fid = trim((string) ($rec['id_faskes'] ?? ''));
            $tahunRaw = trim((string) ($rec['tahun'] ?? ''));
            $sumber = trim((string) ($rec['sumber_data'] ?? ''));
            if ($fid === '' || $tahunRaw === '' || !is_numeric($tahunRaw) || $sumber === '') {
                throw new InvalidArgumentException('Setiap baris wajib memiliki id_faskes, tahun, dan sumber_data.');
            }
            $tt = trim((string) ($rec['tempat_tidur_total'] ?? ''));
            $bor = trim((string) ($rec['bor_persen'] ?? ''));
            $spes = trim((string) ($rec['jumlah_spesialis'] ?? ''));
            $cleaned[] = [
                'id_faskes' => $fid,
                'nama_faskes' => trim((string) ($rec['nama_faskes'] ?? '')),
                'tahun' => (int) $tahunRaw,
                'tempat_tidur_total' => $tt === '' ? null : (int) round((float) $tt),
                'bor_persen' => $bor === '' ? null : (float) $bor,
                'jumlah_spesialis' => $spes === '' ? null : (int) round((float) $spes),
                'ringkasan_kapasitas' => trim((string) ($rec['ringkasan_kapasitas'] ?? '')),
                'sumber_data' => $sumber,
                'catatan' => trim((string) ($rec['catatan'] ?? '')),
            ];
        }

        $pdo = Database::getConnection();
        if ($pdo) {
            try {
                $inserted = 0;
                $updated = 0;
                $checkStmt = $pdo->prepare('SELECT 1 FROM riwayat_kapasitas_faskes WHERE id_faskes = ? AND tahun = ?');
                $upsertStmt = $pdo->prepare("
                    INSERT INTO riwayat_kapasitas_faskes (
                        id_faskes, tahun, tempat_tidur_total, bor_persen,
                        jumlah_spesialis, ringkasan_kapasitas, sumber_data, catatan
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (id_faskes, tahun) DO UPDATE SET
                        tempat_tidur_total = EXCLUDED.tempat_tidur_total,
                        bor_persen = EXCLUDED.bor_persen,
                        jumlah_spesialis = EXCLUDED.jumlah_spesialis,
                        ringkasan_kapasitas = EXCLUDED.ringkasan_kapasitas,
                        sumber_data = EXCLUDED.sumber_data,
                        catatan = EXCLUDED.catatan,
                        updated_at = CURRENT_TIMESTAMP
                ");

                $pdo->beginTransaction();
                foreach ($cleaned as $item) {
                    $checkStmt->execute([$item['id_faskes'], $item['tahun']]);
                    $exists = (bool) $checkStmt->fetchColumn();
                    $upsertStmt->execute([
                        $item['id_faskes'],
                        $item['tahun'],
                        $item['tempat_tidur_total'],
                        $item['bor_persen'],
                        $item['jumlah_spesialis'],
                        $item['ringkasan_kapasitas'] !== '' ? $item['ringkasan_kapasitas'] : null,
                        $item['sumber_data'],
                        $item['catatan'] !== '' ? $item['catatan'] : null,
                    ]);
                    if ($exists) {
                        $updated++;
                    } else {
                        $inserted++;
                    }
                }
                $pdo->commit();
                return ['storage' => 'postgresql-postgis', 'inserted' => $inserted, 'updated' => $updated];
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
            }
        }

        // Fallback CSV
        $facRows = self::loadCsv('faskes_titik_semua.csv');
        $facNameById = [];
        foreach ($facRows as $fr) {
            $facNameById[$fr['id_faskes']] = $fr['nama_faskes'];
        }
        $kapRows = self::loadCsv('riwayat_kapasitas_faskes.csv');
        $byKey = [];
        foreach ($kapRows as $kr) {
            $byKey[$kr['id_faskes'] . '::' . $kr['tahun']] = $kr;
        }
        $inserted = 0;
        $updated = 0;
        foreach ($cleaned as $item) {
            $k = $item['id_faskes'] . '::' . $item['tahun'];
            if (isset($byKey[$k])) {
                $updated++;
            } else {
                $inserted++;
            }
            $byKey[$k] = [
                'id_faskes' => $item['id_faskes'],
                'nama_faskes' => $item['nama_faskes'] !== '' ? $item['nama_faskes'] : ($facNameById[$item['id_faskes']] ?? $item['id_faskes']),
                'tahun' => (string) $item['tahun'],
                'tempat_tidur_total' => $item['tempat_tidur_total'] === null ? '' : (string) $item['tempat_tidur_total'],
                'bor_persen' => $item['bor_persen'] === null ? '' : (string) $item['bor_persen'],
                'jumlah_spesialis' => $item['jumlah_spesialis'] === null ? '' : (string) $item['jumlah_spesialis'],
                'ringkasan_kapasitas' => $item['ringkasan_kapasitas'],
                'sumber_data' => $item['sumber_data'],
                'catatan' => $item['catatan'],
            ];
        }
        $merged = array_values($byKey);
        usort($merged, function ($a, $b) {
            $cmp = (int) $b['tahun'] <=> (int) $a['tahun'];
            return $cmp !== 0 ? $cmp : strcmp($a['nama_faskes'], $b['nama_faskes']);
        });
        self::saveCsv('riwayat_kapasitas_faskes.csv', self::CSV_FIELDS, $merged);
        return ['storage' => 'data-folder-csv', 'inserted' => $inserted, 'updated' => $updated, 'capacityHistory' => $merged];
    }
}
