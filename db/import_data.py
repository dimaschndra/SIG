"""
import_data.py
Skrip import dataset GeoJSON & CSV dari folder data/ ke PostgreSQL + PostGIS.

Penggunaan:
  set DATABASE_URL=postgresql://postgres:password@localhost:5432/webgis_rujukan
  python db/import_data.py
"""
import csv
import json
import os
import sys

try:
    import psycopg2
except ImportError:
    print("Error: Paket 'psycopg2' belum terpasang. Jalankan: pip install psycopg2-binary")
    sys.exit(1)

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
SCHEMA_PATH = os.path.join(BASE_DIR, "db", "schema.sql")


def to_multipolygon(geom):
    if geom["type"] == "Polygon":
        return {"type": "MultiPolygon", "coordinates": [geom["coordinates"]]}
    return geom


def main():
    db_url = os.environ.get(
        "DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/webgis_rujukan"
    )
    conn = psycopg2.connect(db_url)
    conn.autocommit = False
    cur = conn.cursor()

    cur.execute("SELECT 1 FROM pg_available_extensions WHERE name = 'postgis';")
    has_postgis = cur.fetchone() is not None
    print(f"Mode database: {'PostgreSQL + PostGIS' if has_postgis else 'PostgreSQL (JSONB GeoJSON fallback, PostGIS tidak terpasang)'}")

    with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
        schema_sql = f.read()

    if not has_postgis:
        import re
        schema_sql = re.sub(r"CREATE EXTENSION IF NOT EXISTS postgis;\s*", "", schema_sql)
        schema_sql = re.sub(r"GEOMETRY\([^)]+\)", "JSONB", schema_sql)
        schema_sql = re.sub(r"CREATE INDEX IF NOT EXISTS \S+ ON \S+ USING GIST \([^)]+\);\s*", "", schema_sql)

    cur.execute(schema_sql)

    def geom_expr(is_point=False):
        if has_postgis:
            return "ST_SetSRID(ST_MakePoint(%s, %s), 4326)" if is_point else "ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326)"
        return "jsonb_build_object('type', 'Point', 'coordinates', jsonb_build_array(%s, %s))" if is_point else "%s::jsonb"

    # Bersihkan tabel sebelum re-import agar idempotent
    cur.execute(
        "TRUNCATE TABLE riwayat_kapasitas_faskes, layanan_sirs_rs, rute_rujukan, matriks_penyakit, faskes, kecamatan, wilayah_administrasi RESTART IDENTITY CASCADE;"
    )

    # 1. Wilayah Administrasi
    with open(os.path.join(DATA_DIR, "batas_administrasi_wilayah.geojson"), "r", encoding="utf-8") as f:
        gj = json.load(f)
    for feat in gj["features"]:
        p = feat["properties"]
        geom_json = json.dumps(to_multipolygon(feat["geometry"]))
        cur.execute(
            f"""
            INSERT INTO wilayah_administrasi (nama_wilayah, kab_kota, status_wilayah, geom)
            VALUES (%s, %s, %s, {geom_expr()})
            """,
            (p.get("nama_wilayah"), p.get("kab_kota"), p.get("status_wilayah"), geom_json),
        )

    # 2. Kecamatan
    with open(os.path.join(DATA_DIR, "batas_kecamatan_lampung_timur.geojson"), "r", encoding="utf-8") as f:
        gj = json.load(f)
    for feat in gj["features"]:
        p = feat["properties"]
        geom_json = json.dumps(to_multipolygon(feat["geometry"]))
        cur.execute(
            f"""
            INSERT INTO kecamatan (
                nama_kec, kab_kota, luas_km2, penduduk_2024, kepadatan_km2,
                zona_wilayah, status_wilayah, centroid_lat, centroid_lon, geom
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, {geom_expr()})
            """,
            (
                p.get("nama_kec"),
                p.get("kab_kota"),
                p.get("luas_km2"),
                p.get("penduduk_2024"),
                p.get("kepadatan_km2"),
                p.get("zona_wilayah"),
                p.get("status_wilayah"),
                p.get("centroid_lat"),
                p.get("centroid_lon"),
                geom_json,
            ),
        )

    # 3. Faskes (hanya membuat Point geom jika lat/lon valid)
    with open(os.path.join(DATA_DIR, "faskes_titik_semua.csv"), "r", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            lat = float(r["latitude"]) if r.get("latitude") else None
            lon = float(r["longitude"]) if r.get("longitude") else None
            geom_sql = geom_expr(is_point=True) if lat is not None and lon is not None else "NULL"
            params = [
                r["id_faskes"],
                r["kode_sirs"],
                r["nama_faskes"],
                r["kategori_faskes"],
                r["tingkat_pelayanan"],
                r["status_rujukan"],
                r["jenis_faskes"],
                r["kelas_faskes"],
                r["kab_kota"],
                r["kecamatan"],
                r["alamat"],
                int(r["tempat_tidur_total"] or 0),
                int(r["tempat_tidur_reguler"] or 0),
                r["poli_dalam"] == "1",
                r["poli_anak"] == "1",
                r["poli_obgyn"] == "1",
                r["poli_bedah"] == "1",
                r["poli_jantung"] == "1",
                r["hemodialisa"] == "1",
                r["poli_saraf"] == "1",
                r["layanan_unggulan"],
                lat,
                lon,
                r["status_koordinat"] if (lat is not None and lon is not None) else "Koordinat belum dilengkapi",
            ]
            if lat is not None and lon is not None:
                params.extend([lon, lat])

            cur.execute(
                f"""
                INSERT INTO faskes (
                    id_faskes, kode_sirs, nama_faskes, kategori_faskes, tingkat_pelayanan,
                    status_rujukan, jenis_faskes, kelas_faskes, kab_kota, kecamatan, alamat,
                    tempat_tidur_total, tempat_tidur_reguler, poli_dalam, poli_anak, poli_obgyn,
                    poli_bedah, poli_jantung, hemodialisa, poli_saraf, layanan_unggulan,
                    latitude, longitude, status_koordinat, geom
                )
                VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, {geom_sql}
                )
                """,
                params,
            )

    # 4. Matriks Rekomendasi Penyakit
    with open(os.path.join(DATA_DIR, "matriks_rekomendasi_penyakit.csv"), "r", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            cur.execute(
                """
                INSERT INTO matriks_penyakit (
                    kategori_kasus, tingkat_kegawatan, faskes_penanganan_rekomendasi,
                    tipe_layanan, alur_spasial, catatan_klinis
                ) VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    r["kategori_kasus"],
                    r["tingkat_kegawatan"],
                    r["faskes_penanganan_rekomendasi"],
                    r["tipe_layanan"],
                    r["alur_spasial"],
                    r["catatan_klinis"],
                ),
            )

    # 5. Rute Rujukan
    with open(os.path.join(DATA_DIR, "rute_alur_rujukan.geojson"), "r", encoding="utf-8") as f:
        gj = json.load(f)
    for feat in gj["features"]:
        p = feat["properties"]
        geom_json = json.dumps(feat["geometry"])
        cur.execute(
            f"""
            INSERT INTO rute_rujukan (
                id_rute, nama_rute, asal_faskes, asal_id, asal_wilayah, asal_kecamatan,
                tujuan_faskes, tujuan_id, tujuan_kelas, tipe_rujukan, kategori_rujukan,
                kategori_kasus, jarak_jalan_km, estimasi_menit, jumlah_node_jalan, status_rute, geom
            ) VALUES (
                %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                {geom_expr()}
            )
            """,
            (
                p.get("id_rute"),
                p.get("nama_rute"),
                p.get("asal_faskes"),
                p.get("asal_id"),
                p.get("asal_wilayah"),
                p.get("asal_kecamatan"),
                p.get("tujuan_faskes"),
                p.get("tujuan_id"),
                p.get("tujuan_kelas"),
                p.get("tipe_rujukan"),
                p.get("kategori_rujukan"),
                p.get("kategori_kasus"),
                p.get("jarak_jalan_km"),
                p.get("estimasi_menit"),
                p.get("jumlah_node_jalan"),
                p.get("status_rute"),
                geom_json,
            ),
        )

    # 6. Layanan SIRS
    sirs_path = os.path.join(DATA_DIR, "layanan_sirs_rs.csv")
    if os.path.exists(sirs_path):
        with open(sirs_path, "r", encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                cur.execute(
                    """
                    INSERT INTO layanan_sirs_rs (
                        id_rs_project, nama_rs, kelas, layanan_tercantum, status_verifikasi
                    ) VALUES (%s, %s, %s, %s, %s)
                    """,
                    (
                        r.get("id_rs_project"),
                        r.get("nama_rs"),
                        r.get("kelas"),
                        r.get("layanan_yang_tercantum_di_sirs"),
                        r.get("status_verifikasi"),
                    ),
                )

    # 7. Riwayat Kapasitas Faskes (Time Series)
    kap_path = os.path.join(DATA_DIR, "riwayat_kapasitas_faskes.csv")
    if os.path.exists(kap_path):
        with open(kap_path, "r", encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                tt = int(r["tempat_tidur_total"]) if r.get("tempat_tidur_total", "").strip() else None
                bor = float(r["bor_persen"]) if r.get("bor_persen", "").strip() else None
                spes = int(r["jumlah_spesialis"]) if r.get("jumlah_spesialis", "").strip() else None
                cur.execute(
                    """
                    INSERT INTO riwayat_kapasitas_faskes (
                        id_faskes, tahun, tempat_tidur_total, bor_persen,
                        jumlah_spesialis, ringkasan_kapasitas, sumber_data, catatan
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (id_faskes, tahun) DO UPDATE SET
                        tempat_tidur_total = EXCLUDED.tempat_tidur_total,
                        bor_persen = EXCLUDED.bor_persen,
                        jumlah_spesialis = EXCLUDED.jumlah_spesialis,
                        ringkasan_kapasitas = EXCLUDED.ringkasan_kapasitas,
                        sumber_data = EXCLUDED.sumber_data,
                        catatan = EXCLUDED.catatan,
                        updated_at = CURRENT_TIMESTAMP
                    """,
                    (
                        r["id_faskes"],
                        int(r["tahun"]),
                        tt,
                        bor,
                        spes,
                        r.get("ringkasan_kapasitas") or None,
                        r.get("sumber_data") or "Profil Terverifikasi",
                        r.get("catatan") or None,
                    ),
                )

    conn.commit()
    cur.close()
    conn.close()
    print("Import data ke PostgreSQL/PostGIS selesai.")


if __name__ == "__main__":
    main()
