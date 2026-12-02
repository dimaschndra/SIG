-- ============================================================================
-- Skema Database PostgreSQL + PostGIS
-- WebGIS Sistem Rujukan Kesehatan Berjenjang & Lintas Batas — Kab. Lampung Timur
-- SRID: 4326 (WGS 84)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;

-- 1. Batas Administrasi Wilayah (Kabupaten/Kota)
CREATE TABLE IF NOT EXISTS wilayah_administrasi (
    id              SERIAL PRIMARY KEY,
    nama_wilayah    VARCHAR(150) NOT NULL,
    kab_kota        VARCHAR(150),
    status_wilayah  VARCHAR(150),
    geom            GEOMETRY(MultiPolygon, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wilayah_geom ON wilayah_administrasi USING GIST (geom);

-- 2. Batas Kecamatan (24 Kecamatan Kab. Lampung Timur + Wilayah Lintas Batas)
CREATE TABLE IF NOT EXISTS kecamatan (
    id              SERIAL PRIMARY KEY,
    nama_kec        VARCHAR(120) NOT NULL,
    kab_kota        VARCHAR(120) NOT NULL,
    luas_km2        NUMERIC(10, 2),
    penduduk_2024   INTEGER,
    kepadatan_km2   NUMERIC(10, 2),
    zona_wilayah    VARCHAR(80),
    status_wilayah  VARCHAR(100),
    centroid_lat    DOUBLE PRECISION,
    centroid_lon    DOUBLE PRECISION,
    geom            GEOMETRY(MultiPolygon, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_kecamatan_geom ON kecamatan USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_kecamatan_nama ON kecamatan (nama_kec, kab_kota);

-- 3. Fasilitas Kesehatan (Puskesmas FKTP & Rumah Sakit Rujukan Kelas C/B/A)
CREATE TABLE IF NOT EXISTS faskes (
    id_faskes           VARCHAR(20) PRIMARY KEY,
    kode_sirs           VARCHAR(30),
    nama_faskes         VARCHAR(200) NOT NULL,
    kategori_faskes     VARCHAR(100),
    tingkat_pelayanan   VARCHAR(100),
    status_rujukan      VARCHAR(100),
    jenis_faskes        VARCHAR(50),
    kelas_faskes        VARCHAR(20),
    kab_kota            VARCHAR(100),
    kecamatan           VARCHAR(100),
    alamat              TEXT,
    tempat_tidur_total  INTEGER DEFAULT 0,
    tempat_tidur_reguler INTEGER DEFAULT 0,
    poli_dalam          BOOLEAN DEFAULT FALSE,
    poli_anak           BOOLEAN DEFAULT FALSE,
    poli_obgyn          BOOLEAN DEFAULT FALSE,
    poli_bedah          BOOLEAN DEFAULT FALSE,
    poli_jantung        BOOLEAN DEFAULT FALSE,
    hemodialisa         BOOLEAN DEFAULT FALSE,
    poli_saraf          BOOLEAN DEFAULT FALSE,
    layanan_unggulan    TEXT,
    latitude            DOUBLE PRECISION,
    longitude           DOUBLE PRECISION,
    status_koordinat    VARCHAR(80),
    geom                GEOMETRY(Point, 4326) -- NULL jika koordinat belum dilengkapi
);
CREATE INDEX IF NOT EXISTS idx_faskes_geom ON faskes USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_faskes_kecamatan ON faskes (kecamatan);

-- 4. Matriks Rekomendasi Penyakit & Jenjang Rujukan
CREATE TABLE IF NOT EXISTS matriks_penyakit (
    id                              SERIAL PRIMARY KEY,
    kategori_kasus                  VARCHAR(255) NOT NULL UNIQUE,
    tingkat_kegawatan               VARCHAR(150),
    faskes_penanganan_rekomendasi   TEXT,
    tipe_layanan                    TEXT,
    alur_spasial                    TEXT,
    catatan_klinis                  TEXT
);

-- 5. Rute Alur Rujukan Berjenjang & Lintas Batas (OSRM Road Network)
CREATE TABLE IF NOT EXISTS rute_rujukan (
    id_rute             VARCHAR(30) PRIMARY KEY,
    nama_rute           VARCHAR(255) NOT NULL,
    asal_faskes         VARCHAR(200),
    asal_id             VARCHAR(20) REFERENCES faskes(id_faskes),
    asal_wilayah        VARCHAR(120),
    asal_kecamatan      VARCHAR(120),
    tujuan_faskes       VARCHAR(200),
    tujuan_id           VARCHAR(20) REFERENCES faskes(id_faskes),
    tujuan_kelas        VARCHAR(20),
    tipe_rujukan        VARCHAR(60),
    kategori_rujukan    VARCHAR(150),
    kategori_kasus      TEXT,
    jarak_jalan_km      NUMERIC(10, 2),
    estimasi_menit      NUMERIC(10, 1),
    jumlah_node_jalan   INTEGER,
    status_rute         VARCHAR(100),
    geom                GEOMETRY(LineString, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rute_geom ON rute_rujukan USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_rute_asal_tujuan ON rute_rujukan (asal_id, tujuan_id);

-- 6. Detail Layanan Tercantum di SIRS Kemenkes
CREATE TABLE IF NOT EXISTS layanan_sirs_rs (
    id                  SERIAL PRIMARY KEY,
    id_rs_project       VARCHAR(20),
    nama_rs             VARCHAR(200),
    kelas               VARCHAR(10),
    layanan_tercantum   TEXT,
    status_verifikasi   TEXT
);

-- 7. Riwayat Kapasitas Faskes per Tahun/Periode (Time Series Terverifikasi, Non-Real-Time)
CREATE TABLE IF NOT EXISTS riwayat_kapasitas_faskes (
    id                  SERIAL PRIMARY KEY,
    id_faskes           VARCHAR(20) NOT NULL REFERENCES faskes(id_faskes) ON DELETE CASCADE,
    tahun               INTEGER NOT NULL,
    tempat_tidur_total  INTEGER,
    bor_persen          NUMERIC(5, 2),
    jumlah_spesialis    INTEGER,
    ringkasan_kapasitas TEXT,
    sumber_data         TEXT NOT NULL,
    catatan             TEXT,
    updated_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_faskes_tahun UNIQUE (id_faskes, tahun)
);
CREATE INDEX IF NOT EXISTS idx_kapasitas_faskes_tahun ON riwayat_kapasitas_faskes (id_faskes, tahun);
