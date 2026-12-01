"""
server.py
Server HTTP modular untuk WebGIS Rekomendasi Faskes Rujukan Kab. Lampung Timur.
- Menyajikan file statis WebGIS (index.html, css/, js/, data/)
- Menyediakan endpoint REST API (/api/health, /api/bootstrap) yang siap membaca
  dari PostgreSQL + PostGIS (jika DATABASE_URL diatur) atau fallback langsung
  ke folder data/.

Penggunaan:
  python backend/server.py
  Buka http://localhost:8080
"""
import csv
import json
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")


def load_csv(filename):
    path = os.path.join(DATA_DIR, filename)
    if not os.path.exists(path):
        return []
    with open(path, "r", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def load_json(filename):
    path = os.path.join(DATA_DIR, filename)
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def load_from_postgis(db_url):
    import psycopg2
    import psycopg2.extras

    conn = psycopg2.connect(db_url)
    cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)

    cur.execute(
        """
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
                    'geometry', ST_AsGeoJSON(geom)::json
                )
            ), '[]'::json)
        ) AS fc FROM wilayah_administrasi;
        """
    )
    wilayah_gj = cur.fetchone()["fc"]

    cur.execute(
        """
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
                    'geometry', ST_AsGeoJSON(geom)::json
                )
            ), '[]'::json)
        ) AS fc FROM kecamatan;
        """
    )
    kec_gj = cur.fetchone()["fc"]

    cur.execute("SELECT * FROM faskes ORDER BY id_faskes;")
    facilities = []
    for r in cur.fetchall():
        row = dict(r)
        row.pop("geom", None)
        for col in [
            "poli_dalam",
            "poli_anak",
            "poli_obgyn",
            "poli_bedah",
            "poli_jantung",
            "hemodialisa",
            "poli_saraf",
        ]:
            row[col] = "1" if row.get(col) else "0"
        row["latitude"] = "" if row["latitude"] is None else str(row["latitude"])
        row["longitude"] = "" if row["longitude"] is None else str(row["longitude"])
        facilities.append(row)

    cur.execute(
        """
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
                    'geometry', ST_AsGeoJSON(geom)::json
                )
            ), '[]'::json)
        ) AS fc FROM rute_rujukan;
        """
    )
    routes_gj = cur.fetchone()["fc"]

    cur.execute("SELECT * FROM matriks_penyakit ORDER BY id;")
    disease_matrix = [dict(r) for r in cur.fetchall()]

    cur.execute(
        "SELECT id_rs_project, nama_rs, kelas, layanan_tercantum AS layanan_yang_tercantum_di_sirs, status_verifikasi FROM layanan_sirs_rs;"
    )
    sirs_services = [dict(r) for r in cur.fetchall()]

    cur.close()
    conn.close()

    return {
        "source": "postgresql-postgis",
        "wilayahGeoJSON": wilayah_gj,
        "kecamatanGeoJSON": kec_gj,
        "facilities": facilities,
        "routesGeoJSON": routes_gj,
        "diseaseMatrix": disease_matrix,
        "sirsServices": sirs_services,
    }


def get_bootstrap_payload():
    db_url = os.environ.get("DATABASE_URL")
    if db_url:
        try:
            return load_from_postgis(db_url)
        except Exception as exc:
            print(f"[WARN] PostGIS fallback ke folder data/: {exc}")

    return {
        "source": "data-folder-api",
        "wilayahGeoJSON": load_json("batas_administrasi_wilayah.geojson"),
        "kecamatanGeoJSON": load_json("batas_kecamatan_lampung_timur.geojson"),
        "facilities": load_csv("faskes_titik_semua.csv"),
        "routesGeoJSON": load_json("rute_alur_rujukan.geojson"),
        "diseaseMatrix": load_csv("matriks_rekomendasi_penyakit.csv"),
        "sirsServices": load_csv("layanan_sirs_rs.csv"),
    }


class WebGISHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def send_json(self, status_code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/health":
            self.send_json(200, {"status": "ok", "postgis_configured": bool(os.environ.get("DATABASE_URL"))})
            return
        if self.path == "/api/bootstrap":
            payload = get_bootstrap_payload()
            self.send_json(200, payload)
            return
        super().do_GET()


def main():
    port = int(os.environ.get("PORT", "8080"))
    server = ThreadingHTTPServer(("127.0.0.1", port), WebGISHandler)
    print(f"WebGIS Server berjalan di http://127.0.0.1:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer dihentikan.")
        server.server_close()


if __name__ == "__main__":
    main()
