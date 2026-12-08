<?php
/**
 * app/models/FaskesModel.php
 * Model untuk data spasial, fasilitas kesehatan, rute rujukan, & bootstrap WebGIS.
 */
class FaskesModel
{
    private static function loadJson(string $filename): array
    {
        $path = Database::dataDir() . DIRECTORY_SEPARATOR . $filename;
        $raw = @file_get_contents($path);
        return $raw ? (json_decode($raw, true) ?: []) : [];
    }

    private static function optFloat($val): ?float
    {
        if ($val === null || trim((string) $val) === '') {
            return null;
        }
        $num = (float) $val;
        return is_finite($num) ? $num : null;
    }

    private static function optInt($val): ?int
    {
        if ($val === null || trim((string) $val) === '') {
            return null;
        }
        return (int) round((float) $val);
    }

    public static function getBootstrap(): array
    {
        $pdo = Database::getConnection();
        if ($pdo) {
            try {
                $geomSel = Database::hasPostGIS($pdo) ? 'ST_AsGeoJSON(geom)::json' : 'geom::json';

                $wilayah = $pdo->query("
                    SELECT json_build_object(
                        'type', 'FeatureCollection',
                        'features', COALESCE(json_agg(
                            json_build_object(
                                'type', 'Feature',
                                'properties', json_build_object(
                                    'nama_wilayah', nama_wilayah,
                                    'kab_kota', kab_kota,
                                    'status_wilayah', status_wilayah
                                ),
                                'geometry', {$geomSel}
                            )
                        ), '[]'::json)
                    ) AS fc FROM wilayah_administrasi
                ")->fetchColumn();

                $kec = $pdo->query("
                    SELECT json_build_object(
                        'type', 'FeatureCollection',
                        'features', COALESCE(json_agg(
                            json_build_object(
                                'type', 'Feature',
                                'properties', json_build_object(
                                    'nama_kec', nama_kec,
                                    'kab_kota', kab_kota,
                                    'luas_km2', luas_km2,
                                    'penduduk_2024', penduduk_2024,
                                    'kepadatan_km2', kepadatan_km2,
                                    'zona_wilayah', zona_wilayah,
                                    'status_wilayah', status_wilayah,
                                    'centroid_lat', centroid_lat,
                                    'centroid_lon', centroid_lon
                                ),
                                'geometry', {$geomSel}
                            )
                        ), '[]'::json)
                    ) AS fc FROM kecamatan
                ")->fetchColumn();

                $routes = $pdo->query("
                    SELECT json_build_object(
                        'type', 'FeatureCollection',
                        'features', COALESCE(json_agg(
                            json_build_object(
                                'type', 'Feature',
                                'properties', json_build_object(
                                    'id_rute', id_rute,
                                    'nama_rute', nama_rute,
                                    'asal_faskes', asal_faskes,
                                    'asal_id', asal_id,
                                    'asal_wilayah', asal_wilayah,
                                    'asal_kecamatan', asal_kecamatan,
                                    'tujuan_faskes', tujuan_faskes,
                                    'tujuan_id', tujuan_id,
                                    'tujuan_kelas', tujuan_kelas,
                                    'tipe_rujukan', tipe_rujukan,
                                    'kategori_rujukan', kategori_rujukan,
                                    'kategori_kasus', kategori_kasus,
                                    'jarak_jalan_km', jarak_jalan_km::float,
                                    'estimasi_menit', estimasi_menit::float,
                                    'jumlah_node_jalan', jumlah_node_jalan,
                                    'status_rute', status_rute
                                ),
                                'geometry', {$geomSel}
                            )
                        ), '[]'::json)
                    ) AS fc FROM rute_rujukan
                ")->fetchColumn();

                $facilities = self::getAllFromPdo($pdo);
                $diseaseMatrix = $pdo->query('SELECT * FROM matriks_penyakit ORDER BY id')->fetchAll();
                $sirs = $pdo->query('SELECT id_rs_project, nama_rs, kelas, layanan_tercantum AS layanan_yang_tercantum_di_sirs, status_verifikasi FROM layanan_sirs_rs')->fetchAll();

                return [
                    'source' => 'postgresql-postgis',
                    'wilayahGeoJSON' => json_decode((string) $wilayah, true),
                    'kecamatanGeoJSON' => json_decode((string) $kec, true),
                    'facilities' => $facilities,
                    'routesGeoJSON' => json_decode((string) $routes, true),
                    'diseaseMatrix' => $diseaseMatrix,
                    'sirsServices' => $sirs,
                    'capacityHistory' => KapasitasModel::getAll(),
                ];
            } catch (Throwable $e) {
                // Fallback ke folder data/
            }
        }

        return [
            'source' => 'data-folder-api',
            'wilayahGeoJSON' => self::loadJson('batas_administrasi_wilayah.geojson'),
            'kecamatanGeoJSON' => self::loadJson('batas_kecamatan_lampung_timur.geojson'),
            'facilities' => KapasitasModel::loadCsv('faskes_titik_semua.csv'),
            'routesGeoJSON' => self::loadJson('rute_alur_rujukan.geojson'),
            'diseaseMatrix' => KapasitasModel::loadCsv('matriks_rekomendasi_penyakit.csv'),
            'sirsServices' => KapasitasModel::loadCsv('layanan_sirs_rs.csv'),
            'capacityHistory' => KapasitasModel::getAll(),
        ];
    }

    private static function getAllFromPdo(PDO $pdo): array
    {
        $rows = $pdo->query('SELECT * FROM faskes ORDER BY id_faskes')->fetchAll();
        $boolCols = ['poli_dalam', 'poli_anak', 'poli_obgyn', 'poli_bedah', 'poli_jantung', 'hemodialisa', 'poli_saraf'];
        foreach ($rows as &$row) {
            unset($row['geom']);
            foreach ($boolCols as $col) {
                $row[$col] = !empty($row[$col]) ? '1' : '0';
            }
            $row['latitude'] = $row['latitude'] === null ? '' : (string) $row['latitude'];
            $row['longitude'] = $row['longitude'] === null ? '' : (string) $row['longitude'];
        }
        return $rows;
    }

    public static function getAll(): array
    {
        $pdo = Database::getConnection();
        if ($pdo) {
            try {
                return self::getAllFromPdo($pdo);
            } catch (Throwable $e) {
                // fallback
            }
        }
        return KapasitasModel::loadCsv('faskes_titik_semua.csv');
    }

    public static function upsert(array $payload, ?string $targetId = null): array
    {
        $nama = trim((string) ($payload['nama_faskes'] ?? ''));
        if ($nama === '') {
            throw new InvalidArgumentException('Nama faskes wajib diisi.');
        }

        $lat = self::optFloat($payload['latitude'] ?? null);
        $lon = self::optFloat($payload['longitude'] ?? null);
        $hasCoords = $lat !== null && $lon !== null && $lat != 0.0 && $lon != 0.0;
        $statusKoor = trim((string) ($payload['status_koordinat'] ?? ''));
        if ($hasCoords) {
            $statusKoor = ($statusKoor !== '' && stripos($statusKoor, 'belum') === false) ? $statusKoor : 'TERVERIFIKASI_RIIL';
        } else {
            $lat = null;
            $lon = null;
            $statusKoor = 'Koordinat belum dilengkapi';
        }

        $kelas = strtoupper(trim((string) ($payload['kelas_faskes'] ?? 'FKTP')));
        $jenis = trim((string) ($payload['jenis_faskes'] ?? ($kelas === 'FKTP' ? 'Puskesmas' : 'RSU')));

        $pdo = Database::getConnection();
        if ($pdo) {
            try {
                $fid = $targetId ?: trim((string) ($payload['id_faskes'] ?? ''));
                if ($fid === '') {
                    $existingIds = array_flip($pdo->query('SELECT id_faskes FROM faskes')->fetchAll(PDO::FETCH_COLUMN));
                    $prefix = in_array($kelas, ['A', 'B', 'C'], true) ? 'RS' : 'PKM';
                    $num = 1;
                    while (isset($existingIds[sprintf('%s%03d', $prefix, $num)]) || isset($existingIds[sprintf('%s%02d', $prefix, $num)])) {
                        $num++;
                    }
                    $fid = sprintf('%s%03d', $prefix, $num);
                }

                $hasPostgis = Database::hasPostGIS($pdo);
                $geomSql = $hasCoords
                    ? ($hasPostgis ? 'ST_SetSRID(ST_MakePoint(?, ?), 4326)' : "jsonb_build_object('type', 'Point', 'coordinates', jsonb_build_array(CAST(? AS DOUBLE PRECISION), CAST(? AS DOUBLE PRECISION)))")
                    : 'NULL';

                $params = [
                    $fid,
                    trim((string) ($payload['kode_sirs'] ?? '-')) ?: '-',
                    $nama,
                    trim((string) ($payload['kategori_faskes'] ?? '')),
                    trim((string) ($payload['tingkat_pelayanan'] ?? '')),
                    trim((string) ($payload['status_rujukan'] ?? '')),
                    $jenis,
                    $kelas,
                    trim((string) ($payload['kab_kota'] ?? 'Kab. Lampung Timur')),
                    trim((string) ($payload['kecamatan'] ?? '')),
                    trim((string) ($payload['alamat'] ?? '')),
                    self::optInt($payload['tempat_tidur_total'] ?? 0) ?? 0,
                    self::optInt($payload['tempat_tidur_reguler'] ?? 0) ?? 0,
                    trim((string) ($payload['layanan_unggulan'] ?? '')),
                    $lat,
                    $lon,
                    $statusKoor,
                ];
                if ($hasCoords) {
                    $params[] = $lon;
                    $params[] = $lat;
                }

                $stmt = $pdo->prepare("
                    INSERT INTO faskes (
                        id_faskes, kode_sirs, nama_faskes, kategori_faskes, tingkat_pelayanan,
                        status_rujukan, jenis_faskes, kelas_faskes, kab_kota, kecamatan, alamat,
                        tempat_tidur_total, tempat_tidur_reguler, layanan_unggulan,
                        latitude, longitude, status_koordinat, geom
                    ) VALUES (
                        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, {$geomSql}
                    )
                    ON CONFLICT (id_faskes) DO UPDATE SET
                        kode_sirs = EXCLUDED.kode_sirs,
                        nama_faskes = EXCLUDED.nama_faskes,
                        kategori_faskes = EXCLUDED.kategori_faskes,
                        tingkat_pelayanan = EXCLUDED.tingkat_pelayanan,
                        status_rujukan = EXCLUDED.status_rujukan,
                        jenis_faskes = EXCLUDED.jenis_faskes,
                        kelas_faskes = EXCLUDED.kelas_faskes,
                        kab_kota = EXCLUDED.kab_kota,
                        kecamatan = EXCLUDED.kecamatan,
                        alamat = EXCLUDED.alamat,
                        tempat_tidur_total = EXCLUDED.tempat_tidur_total,
                        tempat_tidur_reguler = EXCLUDED.tempat_tidur_reguler,
                        layanan_unggulan = EXCLUDED.layanan_unggulan,
                        latitude = EXCLUDED.latitude,
                        longitude = EXCLUDED.longitude,
                        status_koordinat = EXCLUDED.status_koordinat,
                        geom = EXCLUDED.geom
                ");
                $stmt->execute($params);
                return ['storage' => 'postgresql-postgis', 'id_faskes' => $fid];
            } catch (Throwable $e) {
                // fallback ke CSV
            }
        }

        // Fallback CSV
        $rows = KapasitasModel::loadCsv('faskes_titik_semua.csv');
        $fields = !empty($rows) ? array_keys($rows[0]) : ['id_faskes', 'nama_faskes'];
        $existingIds = array_column($rows, null, 'id_faskes');
        $fid = $targetId ?: trim((string) ($payload['id_faskes'] ?? ''));
        if ($fid === '') {
            $prefix = in_array($kelas, ['A', 'B', 'C'], true) ? 'RS' : 'PKM';
            $num = 1;
            while (isset($existingIds[sprintf('%s%03d', $prefix, $num)]) || isset($existingIds[sprintf('%s%02d', $prefix, $num)])) {
                $num++;
            }
            $fid = sprintf('%s%03d', $prefix, $num);
        }

        $idx = null;
        foreach ($rows as $i => $r) {
            if ($r['id_faskes'] === $fid) {
                $idx = $i;
                break;
            }
        }
        $base = $idx !== null ? $rows[$idx] : array_fill_keys($fields, '0');
        $base['id_faskes'] = $fid;
        $base['kode_sirs'] = trim((string) ($payload['kode_sirs'] ?? '-')) ?: '-';
        $base['nama_faskes'] = $nama;
        $base['kategori_faskes'] = trim((string) ($payload['kategori_faskes'] ?? ''));
        $base['tingkat_pelayanan'] = trim((string) ($payload['tingkat_pelayanan'] ?? ''));
        $base['status_rujukan'] = trim((string) ($payload['status_rujukan'] ?? ''));
        $base['jenis_faskes'] = $jenis;
        $base['kelas_faskes'] = $kelas;
        $base['kab_kota'] = trim((string) ($payload['kab_kota'] ?? 'Kab. Lampung Timur'));
        $base['kecamatan'] = trim((string) ($payload['kecamatan'] ?? ''));
        $base['alamat'] = trim((string) ($payload['alamat'] ?? ''));
        $base['tempat_tidur_total'] = (string) (self::optInt($payload['tempat_tidur_total'] ?? 0) ?? 0);
        $base['tempat_tidur_reguler'] = (string) (self::optInt($payload['tempat_tidur_reguler'] ?? 0) ?? 0);
        $base['layanan_unggulan'] = trim((string) ($payload['layanan_unggulan'] ?? ''));
        $base['latitude'] = $hasCoords ? (string) $lat : '';
        $base['longitude'] = $hasCoords ? (string) $lon : '';
        $base['status_koordinat'] = $statusKoor;

        $action = $idx !== null ? 'updated' : 'inserted';
        if ($idx !== null) {
            $rows[$idx] = $base;
        } else {
            $rows[] = $base;
        }
        KapasitasModel::saveCsv('faskes_titik_semua.csv', $fields, $rows);
        return ['storage' => 'data-folder-csv', 'action' => $action, 'id_faskes' => $fid, 'facility' => $base];
    }

    public static function delete(string $targetId): array
    {
        $fid = trim($targetId);
        if ($fid === '') {
            throw new InvalidArgumentException('ID faskes wajib diisi.');
        }

        $pdo = Database::getConnection();
        if ($pdo) {
            try {
                $pdo->beginTransaction();
                $pdo->prepare('DELETE FROM rute_rujukan WHERE asal_id = ? OR tujuan_id = ?')->execute([$fid, $fid]);
                $stmt = $pdo->prepare('DELETE FROM faskes WHERE id_faskes = ? RETURNING id_faskes');
                $stmt->execute([$fid]);
                $deleted = $stmt->fetchColumn();
                $pdo->commit();
                if (!$deleted) {
                    throw new InvalidArgumentException("Faskes {$fid} tidak ditemukan di database.");
                }
                return ['storage' => 'postgresql-postgis', 'deleted' => true, 'id_faskes' => $fid];
            } catch (InvalidArgumentException $e) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $e;
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
            }
        }

        $rows = KapasitasModel::loadCsv('faskes_titik_semua.csv');
        $fields = !empty($rows) ? array_keys($rows[0]) : ['id_faskes', 'nama_faskes'];
        $filtered = array_values(array_filter($rows, fn($r) => $r['id_faskes'] !== $fid));
        if (count($filtered) === count($rows)) {
            throw new InvalidArgumentException("Faskes {$fid} tidak ditemukan.");
        }
        KapasitasModel::saveCsv('faskes_titik_semua.csv', $fields, $filtered);
        return ['storage' => 'data-folder-csv', 'deleted' => true, 'id_faskes' => $fid];
    }
}
