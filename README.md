# WebGIS Rekomendasi Faskes Rujukan — Kab. Lampung Timur

Aplikasi WebGIS interaktif berbasis **Leaflet.js** untuk sistem pendukung keputusan (SPK) rujukan kesehatan berjenjang dan lintas batas di Kabupaten Lampung Timur menuju Rumah Sakit rujukan (RS Kelas C di Lampung Timur, RS Kelas B di Kota Metro, hingga RS Kelas A di Kota Bandar Lampung).

## Struktur Proyek

```
WEBGIS/
├── index.html                  # Antarmuka utama split-screen (sidebar 36% + peta 64%)
├── css/
│   └── style.css               # Tata letak & styling medis-GIS responsif
├── js/
│   ├── dataLoader.js           # Loader API (/api/bootstrap) + fallback ke folder data/
│   ├── referralEngine.js       # Mesin SPK rujukan berjenjang (Dijkstra rute OSRM)
│   ├── mapManager.js           # Pengelola peta Leaflet, layer, marker, & sorotan rute
│   └── app.js                  # Pengendali interaksi UI & rendering rekomendasi
├── data/                       # Dataset riil GeoJSON & CSV (terpisah dari proyek QGIS)
│   ├── batas_administrasi_wilayah.geojson
│   ├── batas_kecamatan_lampung_timur.geojson
│   ├── faskes_titik_semua.csv
│   ├── faskes_titik_semua.geojson
│   ├── puskesmas_lampung_timur.geojson
│   ├── rumah_sakit_rujukan.geojson
│   ├── rute_alur_rujukan.geojson
│   ├── rute_alur_rujukan.csv
│   ├── matriks_rekomendasi_penyakit.csv
│   └── layanan_sirs_rs.csv
├── db/
│   ├── schema.sql              # Skema tabel spasial PostgreSQL + PostGIS (SRID 4326)
│   └── import_data.py          # Skrip import CSV & GeoJSON ke PostgreSQL/PostGIS
└── backend/
    └── server.py               # HTTP server statis + REST API (/api/health, /api/bootstrap)
```

## Cara Menjalankan

### 1. Mode Lokal / API Fallback (Tanpa Setup Database)
Jalankan server Python bawaan dari dalam folder `WEBGIS`:
```bash
cd "c:\Semester 5\PROJECT SIG\WEBGIS"
python backend/server.py
```
Lalu buka browser ke `http://127.0.0.1:8080`.

### 2. Mode PostgreSQL + PostGIS
1. Buat database PostGIS (misal `webgis_rujukan`).
2. Import data dari folder `data/`:
   ```bash
   pip install psycopg2-binary
   set DATABASE_URL=postgresql://postgres:password@localhost:5432/webgis_rujukan
   python db/import_data.py
   ```
3. Jalankan `python backend/server.py` dengan `DATABASE_URL` aktif—API `/api/bootstrap` otomatis membaca dari PostGIS (dan fallback ke `data/` jika koneksi database tidak tersedia).
