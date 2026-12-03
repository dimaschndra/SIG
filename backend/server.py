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
import base64
import csv
import hashlib
import hmac
import json
import math
import os
import secrets
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
DATA_LOCK = threading.Lock()

# Konfigurasi Auth Admin (gunakan env var di produksi)
ADMIN_USER = os.environ.get("ADMIN_USER", "admin")
ADMIN_PASSWORD_PLAIN = os.environ.get("ADMIN_PASSWORD", "adminlamtim2025")
ADMIN_PASSWORD_HASH = os.environ.get(
    "ADMIN_PASSWORD_HASH",
    hashlib.sha256(ADMIN_PASSWORD_PLAIN.encode("utf-8")).hexdigest(),
)
ADMIN_SECRET = os.environ.get("ADMIN_SECRET") or secrets.token_hex(32)
TOKEN_TTL_SECONDS = 7200  # 2 jam
LOGIN_ATTEMPTS = {}
LOGIN_LOCK = threading.Lock()


def verify_admin_credentials(username, password):
    if not hmac.compare_digest((username or "").strip(), ADMIN_USER):
        return False
    pw_hash = hashlib.sha256((password or "").encode("utf-8")).hexdigest()
    return hmac.compare_digest(pw_hash, ADMIN_PASSWORD_HASH)


def create_admin_token(username):
    payload = {"sub": username, "exp": int(time.time()) + TOKEN_TTL_SECONDS}
    payload_b64 = base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8")).decode("ascii").rstrip("=")
    sig = hmac.new(ADMIN_SECRET.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{payload_b64}.{sig}"


def verify_admin_token(token):
    if not token or "." not in token:
        return None
    try:
        payload_b64, sig = token.split(".", 1)
        expected_sig = hmac.new(ADMIN_SECRET.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected_sig):
            return None
        padded = payload_b64 + "=" * (-len(payload_b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def check_rate_limit(client_ip):
    now = time.time()
    with LOGIN_LOCK:
        attempts = [t for t in LOGIN_ATTEMPTS.get(client_ip, []) if now - t < 300]
        LOGIN_ATTEMPTS[client_ip] = attempts
        return len(attempts) < 5


def record_failed_attempt(client_ip):
    now = time.time()
    with LOGIN_LOCK:
        attempts = [t for t in LOGIN_ATTEMPTS.get(client_ip, []) if now - t < 300]
        attempts.append(now)
        LOGIN_ATTEMPTS[client_ip] = attempts


def clear_failed_attempts(client_ip):
    with LOGIN_LOCK:
        LOGIN_ATTEMPTS.pop(client_ip, None)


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
    cur.execute("SELECT 1 FROM pg_available_extensions WHERE name = 'postgis';")
    has_postgis = cur.fetchone() is not None
    geom_select = "ST_AsGeoJSON(geom)::json" if has_postgis else "geom::json"

    cur.execute(
        f"""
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
                    'geometry', {geom_select}
                )
            ), '[]'::json)
        ) AS fc FROM wilayah_administrasi;
        """
    )
    wilayah_gj = cur.fetchone()["fc"]

    cur.execute(
        f"""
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
                    'geometry', {geom_select}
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
        f"""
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
                    'geometry', {geom_select}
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

    cur.execute(
        """
        SELECT rk.id_faskes, f.nama_faskes, rk.tahun, rk.tempat_tidur_total,
               rk.bor_persen, rk.jumlah_spesialis, rk.ringkasan_kapasitas,
               rk.sumber_data, rk.catatan
        FROM riwayat_kapasitas_faskes rk
        JOIN faskes f ON f.id_faskes = rk.id_faskes
        ORDER BY rk.tahun DESC, f.nama_faskes ASC;
        """
    )
    capacity_history = []
    for r in cur.fetchall():
        row = dict(r)
        row["tahun"] = str(row["tahun"])
        row["tempat_tidur_total"] = "" if row["tempat_tidur_total"] is None else str(row["tempat_tidur_total"])
        row["bor_persen"] = "" if row["bor_persen"] is None else str(float(row["bor_persen"]))
        row["jumlah_spesialis"] = "" if row["jumlah_spesialis"] is None else str(row["jumlah_spesialis"])
        row["ringkasan_kapasitas"] = row["ringkasan_kapasitas"] or ""
        row["catatan"] = row["catatan"] or ""
        capacity_history.append(row)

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
        "capacityHistory": capacity_history,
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
        "capacityHistory": load_csv("riwayat_kapasitas_faskes.csv"),
    }


def parse_opt_float(val):
    if val is None or str(val).strip() == "":
        return None
    num = float(str(val).strip())
    return num if math.isfinite(num) else None


def parse_opt_int(val):
    if val is None or str(val).strip() == "":
        return None
    return int(float(str(val).strip()))


def save_csv_rows(filename, fieldnames, rows):
    path = os.path.join(DATA_DIR, filename)
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def sync_faskes_geojson(facilities_rows):
    gj_path = os.path.join(DATA_DIR, "faskes_titik_semua.geojson")
    features = []
    for r in facilities_rows:
        lat = parse_opt_float(r.get("latitude"))
        lon = parse_opt_float(r.get("longitude"))
        if lat is None or lon is None or lat == 0 or lon == 0:
            continue
        props = dict(r)
        props["latitude"] = lat
        props["longitude"] = lon
        props["tempat_tidur_total"] = parse_opt_int(r.get("tempat_tidur_total")) or 0
        props["tempat_tidur_reguler"] = parse_opt_int(r.get("tempat_tidur_reguler")) or 0
        features.append(
            {
                "type": "Feature",
                "properties": props,
                "geometry": {"type": "Point", "coordinates": [lon, lat]},
            }
        )
    with open(gj_path, "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "name": "faskes_titik_semua", "features": features}, f, ensure_ascii=False)


def upsert_facility(payload, target_id=None):
    nama = (payload.get("nama_faskes") or "").strip()
    if not nama:
        raise ValueError("Nama faskes wajib diisi.")

    lat = parse_opt_float(payload.get("latitude"))
    lon = parse_opt_float(payload.get("longitude"))
    has_coords = lat is not None and lon is not None and lat != 0 and lon != 0
    status_koor = (payload.get("status_koordinat") or "").strip()
    if has_coords:
        status_koor = status_koor if status_koor and "belum" not in status_koor.lower() else "TERVERIFIKASI_RIIL"
    else:
        lat = None
        lon = None
        status_koor = "Koordinat belum dilengkapi"

    db_url = os.environ.get("DATABASE_URL")
    if db_url:
        try:
            import psycopg2
            conn = psycopg2.connect(db_url)
            cur = conn.cursor()
            fid = target_id or (payload.get("id_faskes") or "").strip()
            if not fid:
                cur.execute("SELECT id_faskes FROM faskes;")
                existing_ids = {r[0] for r in cur.fetchall()}
                prefix = "RS" if (payload.get("kelas_faskes") or "").upper() in ("A", "B", "C") else "PKM"
                num = 1
                while f"{prefix}{num:03d}" in existing_ids or f"{prefix}{num:02d}" in existing_ids:
                    num += 1
                fid = f"{prefix}{num:03d}"

            cur.execute("SELECT 1 FROM pg_available_extensions WHERE name = 'postgis';")
            has_postgis = cur.fetchone() is not None
            geom_sql = (
                ("ST_SetSRID(ST_MakePoint(%s, %s), 4326)" if has_postgis else "jsonb_build_object('type', 'Point', 'coordinates', jsonb_build_array(%s, %s))")
                if has_coords
                else "NULL"
            )
            params = [
                fid,
                (payload.get("kode_sirs") or "-").strip() or "-",
                nama,
                (payload.get("kategori_faskes") or "").strip(),
                (payload.get("tingkat_pelayanan") or "").strip(),
                (payload.get("status_rujukan") or "").strip(),
                (payload.get("jenis_faskes") or ("Puskesmas" if (payload.get("kelas_faskes") or "").upper() == "FKTP" else "RSU")).strip(),
                (payload.get("kelas_faskes") or "FKTP").strip(),
                (payload.get("kab_kota") or "Kab. Lampung Timur").strip(),
                (payload.get("kecamatan") or "").strip(),
                (payload.get("alamat") or "").strip(),
                parse_opt_int(payload.get("tempat_tidur_total")) or 0,
                parse_opt_int(payload.get("tempat_tidur_reguler")) or 0,
                (payload.get("layanan_unggulan") or "").strip(),
                lat,
                lon,
                status_koor,
            ]
            if has_coords:
                params.extend([lon, lat])

            cur.execute(
                f"""
                INSERT INTO faskes (
                    id_faskes, kode_sirs, nama_faskes, kategori_faskes, tingkat_pelayanan,
                    status_rujukan, jenis_faskes, kelas_faskes, kab_kota, kecamatan, alamat,
                    tempat_tidur_total, tempat_tidur_reguler, layanan_unggulan,
                    latitude, longitude, status_koordinat, geom
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, {geom_sql}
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
                    geom = EXCLUDED.geom;
                """,
                params,
            )
            conn.commit()
            cur.close()
            conn.close()
            return {"storage": "postgresql-postgis", "id_faskes": fid}
        except Exception as exc:
            print(f"[WARN] PostGIS write fallback ke CSV: {exc}")

    with DATA_LOCK:
        path = os.path.join(DATA_DIR, "faskes_titik_semua.csv")
        with open(path, "r", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            fieldnames = list(reader.fieldnames)
            rows = list(reader)

        fid = target_id or (payload.get("id_faskes") or "").strip()
        existing_ids = {r["id_faskes"] for r in rows}
        if not fid:
            prefix = "RS" if (payload.get("kelas_faskes") or "").upper() in ("A", "B", "C") else "PKM"
            num = 1
            while f"{prefix}{num:03d}" in existing_ids or f"{prefix}{num:02d}" in existing_ids:
                num += 1
            fid = f"{prefix}{num:03d}"

        idx = next((i for i, r in enumerate(rows) if r["id_faskes"] == fid), None)
        base_row = dict(rows[idx]) if idx is not None else {fn: "0" if fn.startswith("poli_") or fn == "hemodialisa" else "" for fn in fieldnames}
        kelas = (payload.get("kelas_faskes") or base_row.get("kelas_faskes") or "FKTP").strip()
        base_row.update(
            {
                "id_faskes": fid,
                "kode_sirs": (payload.get("kode_sirs") or base_row.get("kode_sirs") or "-").strip() or "-",
                "nama_faskes": nama,
                "kategori_faskes": (payload.get("kategori_faskes") or base_row.get("kategori_faskes") or "").strip(),
                "tingkat_pelayanan": (payload.get("tingkat_pelayanan") or base_row.get("tingkat_pelayanan") or "").strip(),
                "status_rujukan": (payload.get("status_rujukan") or base_row.get("status_rujukan") or "").strip(),
                "jenis_faskes": (payload.get("jenis_faskes") or base_row.get("jenis_faskes") or ("Puskesmas" if kelas == "FKTP" else "RSU")).strip(),
                "kelas_faskes": kelas,
                "kab_kota": (payload.get("kab_kota") or base_row.get("kab_kota") or "Kab. Lampung Timur").strip(),
                "kecamatan": (payload.get("kecamatan") or base_row.get("kecamatan") or "").strip(),
                "alamat": (payload.get("alamat") or base_row.get("alamat") or "").strip(),
                "tempat_tidur_total": str(parse_opt_int(payload.get("tempat_tidur_total")) if payload.get("tempat_tidur_total") not in (None, "") else (base_row.get("tempat_tidur_total") or "0")),
                "tempat_tidur_reguler": str(parse_opt_int(payload.get("tempat_tidur_reguler")) if payload.get("tempat_tidur_reguler") not in (None, "") else (base_row.get("tempat_tidur_reguler") or "0")),
                "layanan_unggulan": (payload.get("layanan_unggulan") or base_row.get("layanan_unggulan") or "").strip(),
                "latitude": "" if not has_coords else str(lat),
                "longitude": "" if not has_coords else str(lon),
                "status_koordinat": status_koor,
            }
        )
        if idx is not None:
            rows[idx] = base_row
            action = "updated"
        else:
            rows.append(base_row)
            action = "inserted"

        save_csv_rows("faskes_titik_semua.csv", fieldnames, rows)
        sync_faskes_geojson(rows)
        return {"storage": "data-folder-csv", "action": action, "facility": base_row}


def upsert_capacity_batch(records):
    if not records:
        raise ValueError("Tidak ada baris kapasitas yang dikirim.")

    cleaned = []
    for rec in records:
        fid = (rec.get("id_faskes") or "").strip()
        tahun = parse_opt_int(rec.get("tahun"))
        sumber = (rec.get("sumber_data") or "").strip()
        if not fid or not tahun or not sumber:
            raise ValueError("Setiap baris wajib memiliki id_faskes, tahun, dan sumber_data.")
        cleaned.append(
            {
                "id_faskes": fid,
                "nama_faskes": (rec.get("nama_faskes") or "").strip(),
                "tahun": tahun,
                "tempat_tidur_total": parse_opt_int(rec.get("tempat_tidur_total")),
                "bor_persen": parse_opt_float(rec.get("bor_persen")),
                "jumlah_spesialis": parse_opt_int(rec.get("jumlah_spesialis")),
                "ringkasan_kapasitas": (rec.get("ringkasan_kapasitas") or "").strip(),
                "sumber_data": sumber,
                "catatan": (rec.get("catatan") or "").strip(),
            }
        )

    db_url = os.environ.get("DATABASE_URL")
    if db_url:
        try:
            import psycopg2
            conn = psycopg2.connect(db_url)
            cur = conn.cursor()
            inserted, updated = 0, 0
            for item in cleaned:
                cur.execute(
                    "SELECT 1 FROM riwayat_kapasitas_faskes WHERE id_faskes = %s AND tahun = %s;",
                    (item["id_faskes"], item["tahun"]),
                )
                exists = cur.fetchone() is not None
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
                        updated_at = CURRENT_TIMESTAMP;
                    """,
                    (
                        item["id_faskes"],
                        item["tahun"],
                        item["tempat_tidur_total"],
                        item["bor_persen"],
                        item["jumlah_spesialis"],
                        item["ringkasan_kapasitas"] or None,
                        item["sumber_data"],
                        item["catatan"] or None,
                    ),
                )
                if exists:
                    updated += 1
                else:
                    inserted += 1
            conn.commit()
            cur.close()
            conn.close()
            return {"storage": "postgresql-postgis", "inserted": inserted, "updated": updated}
        except Exception as exc:
            print(f"[WARN] PostGIS capacity upsert fallback ke CSV: {exc}")

    with DATA_LOCK:
        fac_rows = load_csv("faskes_titik_semua.csv")
        fac_name_by_id = {r["id_faskes"]: r["nama_faskes"] for r in fac_rows}
        kap_rows = load_csv("riwayat_kapasitas_faskes.csv")
        fieldnames = [
            "id_faskes", "nama_faskes", "tahun", "tempat_tidur_total",
            "bor_persen", "jumlah_spesialis", "ringkasan_kapasitas", "sumber_data", "catatan"
        ]
        by_key = {(r["id_faskes"], str(r["tahun"])): r for r in kap_rows}
        inserted, updated = 0, 0
        for item in cleaned:
            key = (item["id_faskes"], str(item["tahun"]))
            if key in by_key:
                updated += 1
            else:
                inserted += 1
            by_key[key] = {
                "id_faskes": item["id_faskes"],
                "nama_faskes": item["nama_faskes"] or fac_name_by_id.get(item["id_faskes"], item["id_faskes"]),
                "tahun": str(item["tahun"]),
                "tempat_tidur_total": "" if item["tempat_tidur_total"] is None else str(item["tempat_tidur_total"]),
                "bor_persen": "" if item["bor_persen"] is None else str(item["bor_persen"]),
                "jumlah_spesialis": "" if item["jumlah_spesialis"] is None else str(item["jumlah_spesialis"]),
                "ringkasan_kapasitas": item["ringkasan_kapasitas"],
                "sumber_data": item["sumber_data"],
                "catatan": item["catatan"],
            }
        merged = sorted(by_key.values(), key=lambda x: (-int(x["tahun"]), x["nama_faskes"]))
        save_csv_rows("riwayat_kapasitas_faskes.csv", fieldnames, merged)
        return {"storage": "data-folder-csv", "inserted": inserted, "updated": updated, "capacityHistory": merged}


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

    def read_json_body(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        raw = self.rfile.read(length) if length > 0 else b"{}"
        return json.loads(raw.decode("utf-8"))

    def require_admin_auth(self):
        auth = self.headers.get("Authorization", "")
        token = auth[7:].strip() if auth.startswith("Bearer ") else ""
        payload = verify_admin_token(token)
        if not payload:
            self.send_json(401, {"error": "Akses ditolak. Silakan login sebagai Admin terlebih dahulu."})
            return None
        return payload

    def do_GET(self):
        if self.path == "/api/health":
            self.send_json(200, {"status": "ok", "postgis_configured": bool(os.environ.get("DATABASE_URL"))})
            return
        if self.path == "/api/bootstrap":
            self.send_json(200, get_bootstrap_payload())
            return
        if self.path == "/api/faskes":
            self.send_json(200, {"facilities": get_bootstrap_payload()["facilities"]})
            return
        if self.path == "/api/kapasitas":
            self.send_json(200, {"capacityHistory": get_bootstrap_payload()["capacityHistory"]})
            return
        if self.path == "/api/admin/verify":
            payload = self.require_admin_auth()
            if payload:
                self.send_json(200, {"authenticated": True, "username": payload.get("sub")})
            return
        super().do_GET()

    def do_POST(self):
        try:
            payload = self.read_json_body()
            if self.path == "/api/admin/login":
                client_ip = self.client_address[0]
                if not check_rate_limit(client_ip):
                    self.send_json(429, {"error": "Terlalu banyak percobaan login gagal. Coba lagi dalam 5 menit."})
                    return
                username = payload.get("username", "")
                password = payload.get("password", "")
                if not verify_admin_credentials(username, password):
                    record_failed_attempt(client_ip)
                    self.send_json(401, {"error": "Username atau password admin salah."})
                    return
                clear_failed_attempts(client_ip)
                token = create_admin_token(ADMIN_USER)
                self.send_json(200, {"token": token, "expiresIn": TOKEN_TTL_SECONDS, "username": ADMIN_USER})
                return

            if not self.require_admin_auth():
                return

            if self.path == "/api/faskes":
                res = upsert_facility(payload)
                self.send_json(201, res)
                return
            if self.path == "/api/kapasitas":
                res = upsert_capacity_batch([payload])
                self.send_json(200, res)
                return
            if self.path == "/api/kapasitas/batch":
                records = payload.get("records") or []
                res = upsert_capacity_batch(records)
                self.send_json(200, res)
                return
            self.send_json(404, {"error": "Endpoint tidak ditemukan."})
        except Exception as exc:
            self.send_json(400, {"error": str(exc)})

    def do_PUT(self):
        try:
            if not self.require_admin_auth():
                return
            if self.path.startswith("/api/faskes/"):
                fid = unquote(self.path.split("/api/faskes/", 1)[1]).strip()
                payload = self.read_json_body()
                res = upsert_facility(payload, target_id=fid)
                self.send_json(200, res)
                return
            self.send_json(404, {"error": "Endpoint tidak ditemukan."})
        except Exception as exc:
            self.send_json(400, {"error": str(exc)})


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
