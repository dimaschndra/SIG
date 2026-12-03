-- Query ringkasan lengkap WebGIS Rujukan Kesehatan Kab. Lampung Timur
-- Menampilkan data faskes, kecamatan, koordinat/geometri, kapasitas time series (2021-2025),
-- dan rute rujukan terdekat dalam 1 tabel hasil (kompatibel PostgreSQL & HeidiSQL).

SELECT
    f.id_faskes,
    f.nama_faskes,
    f.kategori_faskes,
    f.kelas_faskes,
    f.kecamatan,
    f.kab_kota,
    k.penduduk_2024,
    k.zona_wilayah,
    f.latitude,
    f.longitude,
    f.status_koordinat,
    f.geom::text AS geom_geojson,
    rk.tahun AS tahun_kapasitas,
    rk.tempat_tidur_total,
    rk.bor_persen,
    rk.jumlah_spesialis,
    rk.ringkasan_kapasitas,
    rk.sumber_data,
    rute_terdekat.tujuan_faskes AS rs_rujukan_terdekat,
    rute_terdekat.jarak_jalan_km AS jarak_terdekat_km,
    rute_terdekat.estimasi_menit AS estimasi_menit
FROM faskes f
LEFT JOIN kecamatan k
    ON LOWER(TRIM(k.nama_kec)) = LOWER(TRIM(f.kecamatan))
    AND LOWER(TRIM(k.kab_kota)) = LOWER(TRIM(f.kab_kota))
LEFT JOIN riwayat_kapasitas_faskes rk
    ON rk.id_faskes = f.id_faskes
LEFT JOIN LATERAL (
    SELECT
        r.tujuan_faskes,
        r.jarak_jalan_km,
        r.estimasi_menit
    FROM rute_rujukan r
    WHERE r.asal_id = f.id_faskes
    ORDER BY r.jarak_jalan_km ASC
    LIMIT 1
) rute_terdekat ON TRUE
ORDER BY
    f.id_faskes ASC,
    rk.tahun DESC NULLS LAST;
