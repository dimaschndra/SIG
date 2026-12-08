<?php
/**
 * db/import_data.php
 * Skrip CLI PHP untuk mengimpor seluruh dataset GeoJSON & CSV dari folder data/ ke PostgreSQL (+ PostGIS jika tersedia).
 *
 * Penggunaan:
 *   php db/import_data.php
 */

require_once dirname(__DIR__) . '/app/config/Database.php';
require_once dirname(__DIR__) . '/app/models/KapasitasModel.php';

$pdo = Database::getConnection();
if (!$pdo) {
    fwrite(STDERR, "Gagal terhubung ke PostgreSQL. Periksa DATABASE_URL / konfigurasi di app/config/Database.php.\n");
    exit(1);
}

$hasPostgis = Database::hasPostGIS($pdo);
echo "Mode database: " . ($hasPostgis ? "PostgreSQL + PostGIS" : "PostgreSQL (JSONB GeoJSON)") . "\n";

$schemaSql = file_get_contents(__DIR__ . '/schema.sql');
if (!$hasPostgis) {
    $schemaSql = preg_replace('/CREATE EXTENSION IF NOT EXISTS postgis;\s*/', '', $schemaSql);
    $schemaSql = preg_replace('/GEOMETRY\([^)]+\)/', 'JSONB', $schemaSql);
    $schemaSql = preg_replace('/CREATE INDEX IF NOT EXISTS \S+ ON \S+ USING GIST \([^)]+\);\s*/', '', $schemaSql);
}

$toMultiPolygon = static function (array $geom): array {
    if (($geom['type'] ?? '') === 'Polygon') {
        return ['type' => 'MultiPolygon', 'coordinates' => [$geom['coordinates']]];
    }
    return $geom;
};

$geomExpr = static function (bool $isPoint = false) use ($hasPostgis): string {
    if ($hasPostgis) {
        return $isPoint ? 'ST_SetSRID(ST_MakePoint(?, ?), 4326)' : 'ST_SetSRID(ST_GeomFromGeoJSON(?), 4326)';
    }
    return $isPoint ? "jsonb_build_object('type', 'Point', 'coordinates', jsonb_build_array(?, ?))" : '?::jsonb';
};

$dataDir = Database::dataDir();
$pdo->beginTransaction();

try {
    $pdo->exec($schemaSql);
    $pdo->exec('TRUNCATE TABLE riwayat_kapasitas_faskes, layanan_sirs_rs, rute_rujukan, matriks_penyakit, faskes, kecamatan, wilayah_administrasi RESTART IDENTITY CASCADE;');

    // 1. Wilayah Administrasi
    $wilayah = json_decode((string) file_get_contents($dataDir . '/batas_administrasi_wilayah.geojson'), true);
    $stmtW = $pdo->prepare("INSERT INTO wilayah_administrasi (nama_wilayah, kab_kota, status_wilayah, geom) VALUES (?, ?, ?, {$geomExpr()})");
    foreach ($wilayah['features'] ?? [] as $feat) {
        $p = $feat['properties'] ?? [];
        $stmtW->execute([
            $p['nama_wilayah'] ?? null,
            $p['kab_kota'] ?? null,
            $p['status_wilayah'] ?? null,
            json_encode($toMultiPolygon($feat['geometry'])),
        ]);
    }

    // 2. Kecamatan
    $kec = json_decode((string) file_get_contents($dataDir . '/batas_kecamatan_lampung_timur.geojson'), true);
    $stmtK = $pdo->prepare("INSERT INTO kecamatan (nama_kec, kab_kota, luas_km2, penduduk_2024, kepadatan_km2, zona_wilayah, status_wilayah, centroid_lat, centroid_lon, geom) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, {$geomExpr()})");
    foreach ($kec['features'] ?? [] as $feat) {
        $p = $feat['properties'] ?? [];
        $stmtK->execute([
            $p['nama_kec'] ?? null,
            $p['kab_kota'] ?? null,
            $p['luas_km2'] ?? null,
            $p['penduduk_2024'] ?? null,
            $p['kepadatan_km2'] ?? null,
            $p['zona_wilayah'] ?? null,
            $p['status_wilayah'] ?? null,
            $p['centroid_lat'] ?? null,
            $p['centroid_lon'] ?? null,
            json_encode($toMultiPolygon($feat['geometry'])),
        ]);
    }

    // 3. Faskes
    $stmtFWithGeom = $pdo->prepare("INSERT INTO faskes (id_faskes, kode_sirs, nama_faskes, kategori_faskes, tingkat_pelayanan, status_rujukan, jenis_faskes, kelas_faskes, kab_kota, kecamatan, alamat, tempat_tidur_total, tempat_tidur_reguler, poli_dalam, poli_anak, poli_obgyn, poli_bedah, poli_jantung, hemodialisa, poli_saraf, layanan_unggulan, latitude, longitude, status_koordinat, geom) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, {$geomExpr(true)})");
    $stmtFNoGeom = $pdo->prepare("INSERT INTO faskes (id_faskes, kode_sirs, nama_faskes, kategori_faskes, tingkat_pelayanan, status_rujukan, jenis_faskes, kelas_faskes, kab_kota, kecamatan, alamat, tempat_tidur_total, tempat_tidur_reguler, poli_dalam, poli_anak, poli_obgyn, poli_bedah, poli_jantung, hemodialisa, poli_saraf, layanan_unggulan, latitude, longitude, status_koordinat, geom) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)");
    foreach (KapasitasModel::loadCsv('faskes_titik_semua.csv') as $r) {
        $lat = trim((string) ($r['latitude'] ?? '')) !== '' ? (float) $r['latitude'] : null;
        $lon = trim((string) ($r['longitude'] ?? '')) !== '' ? (float) $r['longitude'] : null;
        $hasCoords = $lat !== null && $lon !== null;
        $params = [
            $r['id_faskes'], $r['kode_sirs'], $r['nama_faskes'], $r['kategori_faskes'],
            $r['tingkat_pelayanan'], $r['status_rujukan'], $r['jenis_faskes'], $r['kelas_faskes'],
            $r['kab_kota'], $r['kecamatan'], $r['alamat'],
            (int) ($r['tempat_tidur_total'] ?: 0), (int) ($r['tempat_tidur_reguler'] ?: 0),
            ($r['poli_dalam'] ?? '') === '1' ? 'true' : 'false',
            ($r['poli_anak'] ?? '') === '1' ? 'true' : 'false',
            ($r['poli_obgyn'] ?? '') === '1' ? 'true' : 'false',
            ($r['poli_bedah'] ?? '') === '1' ? 'true' : 'false',
            ($r['poli_jantung'] ?? '') === '1' ? 'true' : 'false',
            ($r['hemodialisa'] ?? '') === '1' ? 'true' : 'false',
            ($r['poli_saraf'] ?? '') === '1' ? 'true' : 'false',
            $r['layanan_unggulan'], $lat, $lon,
            $hasCoords ? $r['status_koordinat'] : 'Koordinat belum dilengkapi',
        ];
        if ($hasCoords) {
            $params[] = $lon;
            $params[] = $lat;
            $stmtFWithGeom->execute($params);
        } else {
            $stmtFNoGeom->execute($params);
        }
    }

    // 4. Matriks Penyakit
    $stmtM = $pdo->prepare('INSERT INTO matriks_penyakit (kategori_kasus, tingkat_kegawatan, faskes_penanganan_rekomendasi, tipe_layanan, alur_spasial, catatan_klinis) VALUES (?, ?, ?, ?, ?, ?)');
    foreach (KapasitasModel::loadCsv('matriks_rekomendasi_penyakit.csv') as $r) {
        $stmtM->execute([$r['kategori_kasus'], $r['tingkat_kegawatan'], $r['faskes_penanganan_rekomendasi'], $r['tipe_layanan'], $r['alur_spasial'], $r['catatan_klinis']]);
    }

    // 5. Rute Rujukan
    $routes = json_decode((string) file_get_contents($dataDir . '/rute_alur_rujukan.geojson'), true);
    $stmtR = $pdo->prepare("INSERT INTO rute_rujukan (id_rute, nama_rute, asal_faskes, asal_id, asal_wilayah, asal_kecamatan, tujuan_faskes, tujuan_id, tujuan_kelas, tipe_rujukan, kategori_rujukan, kategori_kasus, jarak_jalan_km, estimasi_menit, jumlah_node_jalan, status_rute, geom) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, {$geomExpr()})");
    foreach ($routes['features'] ?? [] as $feat) {
        $p = $feat['properties'] ?? [];
        $stmtR->execute([
            $p['id_rute'] ?? null, $p['nama_rute'] ?? null, $p['asal_faskes'] ?? null, $p['asal_id'] ?? null,
            $p['asal_wilayah'] ?? null, $p['asal_kecamatan'] ?? null, $p['tujuan_faskes'] ?? null, $p['tujuan_id'] ?? null,
            $p['tujuan_kelas'] ?? null, $p['tipe_rujukan'] ?? null, $p['kategori_rujukan'] ?? null, $p['kategori_kasus'] ?? null,
            $p['jarak_jalan_km'] ?? null, $p['estimasi_menit'] ?? null, $p['jumlah_node_jalan'] ?? null, $p['status_rute'] ?? null,
            json_encode($feat['geometry']),
        ]);
    }

    // 6. Layanan SIRS
    $stmtS = $pdo->prepare('INSERT INTO layanan_sirs_rs (id_rs_project, nama_rs, kelas, layanan_tercantum, status_verifikasi) VALUES (?, ?, ?, ?, ?)');
    foreach (KapasitasModel::loadCsv('layanan_sirs_rs.csv') as $r) {
        $stmtS->execute([$r['id_rs_project'], $r['nama_rs'], $r['kelas'], $r['layanan_yang_tercantum_di_sirs'], $r['status_verifikasi']]);
    }

    // 7. Riwayat Kapasitas
    $stmtKap = $pdo->prepare('INSERT INTO riwayat_kapasitas_faskes (id_faskes, tahun, tempat_tidur_total, bor_persen, jumlah_spesialis, ringkasan_kapasitas, sumber_data, catatan) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id_faskes, tahun) DO UPDATE SET tempat_tidur_total = EXCLUDED.tempat_tidur_total, bor_persen = EXCLUDED.bor_persen, jumlah_spesialis = EXCLUDED.jumlah_spesialis, ringkasan_kapasitas = EXCLUDED.ringkasan_kapasitas, sumber_data = EXCLUDED.sumber_data, catatan = EXCLUDED.catatan');
    foreach (KapasitasModel::loadCsv('riwayat_kapasitas_faskes.csv') as $r) {
        $stmtKap->execute([
            $r['id_faskes'],
            (int) $r['tahun'],
            trim((string) ($r['tempat_tidur_total'] ?? '')) !== '' ? (int) $r['tempat_tidur_total'] : null,
            trim((string) ($r['bor_persen'] ?? '')) !== '' ? (float) $r['bor_persen'] : null,
            trim((string) ($r['jumlah_spesialis'] ?? '')) !== '' ? (int) $r['jumlah_spesialis'] : null,
            $r['ringkasan_kapasitas'] ?: null,
            $r['sumber_data'] ?: 'Profil Terverifikasi',
            $r['catatan'] ?: null,
        ]);
    }

    $pdo->commit();
    echo "Import data ke PostgreSQL via PHP selesai.\n";
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    fwrite(STDERR, "Error import: " . $e->getMessage() . "\n");
    exit(1);
}
