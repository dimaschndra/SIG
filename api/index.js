/**
 * api/index.js
 * Vercel Serverless API untuk SIAKES WebGIS Rujukan Kesehatan Kab. Lampung Timur.
 * Terhubung ke Neon PostgreSQL (+ PostGIS atau JSONB) melalui process.env.DATABASE_URL.
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");

const DATA_DIR = path.join(process.cwd(), "data");
const TOKEN_TTL_SEC = 7200;
const loginAttempts = new Map();

let pool = null;
let cachedHasPostgis = null;

function getPool() {
  if (pool) return pool;
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) return null;
  const needsSsl = dbUrl.includes("neon.tech") || dbUrl.includes("sslmode=require");
  pool = new Pool({
    connectionString: dbUrl,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    max: 5,
  });
  return pool;
}

async function hasPostGIS(client) {
  if (cachedHasPostgis !== null) return cachedHasPostgis;
  try {
    const res = await client.query("SELECT 1 FROM pg_available_extensions WHERE name = 'postgis'");
    cachedHasPostgis = res.rowCount > 0;
  } catch (_) {
    cachedHasPostgis = false;
  }
  return cachedHasPostgis;
}

function getAdminUser() {
  return process.env.ADMIN_USER || "admin";
}

function getAdminPasswordHash() {
  if (process.env.ADMIN_PASSWORD_HASH) return process.env.ADMIN_PASSWORD_HASH;
  const plain = process.env.ADMIN_PASSWORD || "adminlamtim2025";
  return crypto.createHash("sha256").update(plain, "utf8").digest("hex");
}

function getAdminSecret() {
  if (process.env.ADMIN_SECRET) return process.env.ADMIN_SECRET;
  return crypto.createHash("sha256").update(`siakes-secret:${getAdminPasswordHash()}`).digest("hex");
}

function createToken(username) {
  const payload = { sub: username, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SEC };
  const b64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getAdminSecret()).update(b64).digest("hex");
  return `${b64}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes(".")) return null;
  const [b64, sig] = token.split(".", 2);
  const expected = crypto.createHmac("sha256", getAdminSecret()).update(b64).digest("hex");
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig, "utf8"), Buffer.from(expected, "utf8"))) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
    if (Number(payload.exp || 0) < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

function requireAdminAuth(req, res) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: "Akses ditolak. Silakan login sebagai Admin terlebih dahulu." });
    return null;
  }
  return payload;
}

function parseCSV(text) {
  const clean = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
      i++;
    } else if (ch === "\n") {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  if (rows.length === 0) return [];
  const headers = rows[0];
  return rows
    .slice(1)
    .filter((r) => r.some((c) => c !== ""))
    .map((r) => {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = r[idx] !== undefined ? r[idx] : "";
      });
      return obj;
    });
}

function loadCsvFile(filename) {
  const p = path.join(DATA_DIR, filename);
  if (!fs.existsSync(p)) return [];
  return parseCSV(fs.readFileSync(p, "utf8"));
}

function loadJsonFile(filename) {
  const p = path.join(DATA_DIR, filename);
  if (!fs.existsSync(p)) return {};
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

const optFloat = (v) => {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

const optInt = (v) => {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? Math.round(n) : null;
};

function normalizePdoFacilityRows(rows) {
  const boolCols = [
    "poli_dalam", "poli_anak", "poli_obgyn", "poli_bedah",
    "poli_jantung", "hemodialisa", "poli_saraf",
  ];
  return rows.map((r) => {
    const out = { ...r };
    delete out.geom;
    boolCols.forEach((c) => {
      out[c] = out[c] ? "1" : "0";
    });
    out.latitude = out.latitude === null || out.latitude === undefined ? "" : String(out.latitude);
    out.longitude = out.longitude === null || out.longitude === undefined ? "" : String(out.longitude);
    return out;
  });
}

async function getCapacityAll() {
  const p = getPool();
  if (p) {
    const res = await p.query(`
      SELECT rk.id_faskes, f.nama_faskes, rk.tahun, rk.tempat_tidur_total,
             rk.bor_persen, rk.jumlah_spesialis, rk.ringkasan_kapasitas,
             rk.sumber_data, rk.catatan
      FROM riwayat_kapasitas_faskes rk
      JOIN faskes f ON f.id_faskes = rk.id_faskes
      ORDER BY rk.tahun DESC, f.nama_faskes ASC
    `);
    return res.rows.map((r) => ({
      id_faskes: r.id_faskes,
      nama_faskes: r.nama_faskes,
      tahun: String(r.tahun),
      tempat_tidur_total: r.tempat_tidur_total === null ? "" : String(r.tempat_tidur_total),
      bor_persen: r.bor_persen === null ? "" : String(Number(r.bor_persen)),
      jumlah_spesialis: r.jumlah_spesialis === null ? "" : String(r.jumlah_spesialis),
      ringkasan_kapasitas: r.ringkasan_kapasitas || "",
      sumber_data: r.sumber_data || "",
      catatan: r.catatan || "",
    }));
  }
  return loadCsvFile("riwayat_kapasitas_faskes.csv");
}

async function getBootstrap() {
  const p = getPool();
  if (p) {
    const postgis = await hasPostGIS(p);
    const geomSel = postgis ? "ST_AsGeoJSON(geom)::json" : "geom::json";

    const [wilRes, kecRes, facRes, routeRes, matRes, sirsRes, capRows] = await Promise.all([
      p.query(`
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
              'geometry', ${geomSel}
            )
          ), '[]'::json)
        ) AS fc FROM wilayah_administrasi
      `),
      p.query(`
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
              'geometry', ${geomSel}
            )
          ), '[]'::json)
        ) AS fc FROM kecamatan
      `),
      p.query("SELECT * FROM faskes ORDER BY id_faskes"),
      p.query(`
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
              'geometry', ${geomSel}
            )
          ), '[]'::json)
        ) AS fc FROM rute_rujukan
      `),
      p.query("SELECT * FROM matriks_penyakit ORDER BY id"),
      p.query("SELECT id_rs_project, nama_rs, kelas, layanan_tercantum AS layanan_yang_tercantum_di_sirs, status_verifikasi FROM layanan_sirs_rs"),
      getCapacityAll(),
    ]);

    return {
      source: postgis ? "neon-postgresql-postgis" : "neon-postgresql-jsonb",
      wilayahGeoJSON: wilRes.rows[0].fc,
      kecamatanGeoJSON: kecRes.rows[0].fc,
      facilities: normalizePdoFacilityRows(facRes.rows),
      routesGeoJSON: routeRes.rows[0].fc,
      diseaseMatrix: matRes.rows,
      sirsServices: sirsRes.rows,
      capacityHistory: capRows,
    };
  }

  return {
    source: "static-data-fallback",
    wilayahGeoJSON: loadJsonFile("batas_administrasi_wilayah.geojson"),
    kecamatanGeoJSON: loadJsonFile("batas_kecamatan_lampung_timur.geojson"),
    facilities: loadCsvFile("faskes_titik_semua.csv"),
    routesGeoJSON: loadJsonFile("rute_alur_rujukan.geojson"),
    diseaseMatrix: loadCsvFile("matriks_rekomendasi_penyakit.csv"),
    sirsServices: loadCsvFile("layanan_sirs_rs.csv"),
    capacityHistory: loadCsvFile("riwayat_kapasitas_faskes.csv"),
  };
}

async function upsertFaskes(payload, targetId = null) {
  const p = getPool();
  if (!p) throw new Error("DATABASE_URL belum diatur di Vercel Environment Variables.");

  const nama = String(payload.nama_faskes || "").trim();
  if (!nama) throw new Error("Nama faskes wajib diisi.");

  let lat = optFloat(payload.latitude);
  let lon = optFloat(payload.longitude);
  const hasCoords = lat !== null && lon !== null && lat !== 0 && lon !== 0;
  let statusKoor = String(payload.status_koordinat || "").trim();
  if (hasCoords) {
    statusKoor = statusKoor && !statusKoor.toLowerCase().includes("belum") ? statusKoor : "TERVERIFIKASI_RIIL";
  } else {
    lat = null;
    lon = null;
    statusKoor = "Koordinat belum dilengkapi";
  }

  const kelas = String(payload.kelas_faskes || "FKTP").trim().toUpperCase();
  const jenis = String(payload.jenis_faskes || (kelas === "FKTP" ? "Puskesmas" : "RSU")).trim();

  let fid = targetId || String(payload.id_faskes || "").trim();
  if (!fid) {
    const existingRes = await p.query("SELECT id_faskes FROM faskes");
    const existingIds = new Set(existingRes.rows.map((r) => r.id_faskes));
    const prefix = ["A", "B", "C"].includes(kelas) ? "RS" : "PKM";
    let num = 1;
    while (existingIds.has(`${prefix}${String(num).padStart(3, "0")}`) || existingIds.has(`${prefix}${String(num).padStart(2, "0")}`)) {
      num++;
    }
    fid = `${prefix}${String(num).padStart(3, "0")}`;
  }

  const postgis = await hasPostGIS(p);
  const geomSql = hasCoords
    ? (postgis
        ? "ST_SetSRID(ST_MakePoint($18::double precision, $19::double precision), 4326)"
        : "jsonb_build_object('type', 'Point', 'coordinates', jsonb_build_array($18::double precision, $19::double precision))")
    : "NULL";

  const params = [
    fid,
    String(payload.kode_sirs || "-").trim() || "-",
    nama,
    String(payload.kategori_faskes || "").trim(),
    String(payload.tingkat_pelayanan || "").trim(),
    String(payload.status_rujukan || "").trim(),
    jenis,
    kelas,
    String(payload.kab_kota || "Kab. Lampung Timur").trim(),
    String(payload.kecamatan || "").trim(),
    String(payload.alamat || "").trim(),
    optInt(payload.tempat_tidur_total) || 0,
    optInt(payload.tempat_tidur_reguler) || 0,
    String(payload.layanan_unggulan || "").trim(),
    lat,
    lon,
    statusKoor,
  ];
  if (hasCoords) {
    params.push(lon, lat);
  }

  await p.query(
    `
    INSERT INTO faskes (
      id_faskes, kode_sirs, nama_faskes, kategori_faskes, tingkat_pelayanan,
      status_rujukan, jenis_faskes, kelas_faskes, kab_kota, kecamatan, alamat,
      tempat_tidur_total, tempat_tidur_reguler, layanan_unggulan,
      latitude, longitude, status_koordinat, geom
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, ${geomSql}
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
    `,
    params
  );

  return { storage: "neon-postgresql", id_faskes: fid };
}

async function deleteFaskes(targetId) {
  const p = getPool();
  if (!p) throw new Error("DATABASE_URL belum diatur di Vercel Environment Variables.");
  const fid = String(targetId || "").trim();
  if (!fid) throw new Error("ID faskes wajib diisi.");

  const client = await p.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM rute_rujukan WHERE asal_id = $1 OR tujuan_id = $1", [fid]);
    const del = await client.query("DELETE FROM faskes WHERE id_faskes = $1 RETURNING id_faskes", [fid]);
    await client.query("COMMIT");
    if (del.rowCount === 0) throw new Error(`Faskes ${fid} tidak ditemukan di database.`);
    return { storage: "neon-postgresql", deleted: true, id_faskes: fid };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function upsertKapasitasBatch(records) {
  const p = getPool();
  if (!p) throw new Error("DATABASE_URL belum diatur di Vercel Environment Variables.");
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error("Tidak ada baris kapasitas yang dikirim.");
  }

  const cleaned = records.map((rec) => {
    const fid = String(rec.id_faskes || "").trim();
    const tahun = optInt(rec.tahun);
    const sumber = String(rec.sumber_data || "").trim();
    if (!fid || !tahun || !sumber) {
      throw new Error("Setiap baris wajib memiliki id_faskes, tahun, dan sumber_data.");
    }
    return {
      id_faskes: fid,
      tahun,
      tempat_tidur_total: optInt(rec.tempat_tidur_total),
      bor_persen: optFloat(rec.bor_persen),
      jumlah_spesialis: optInt(rec.jumlah_spesialis),
      ringkasan_kapasitas: String(rec.ringkasan_kapasitas || "").trim() || null,
      sumber_data: sumber,
      catatan: String(rec.catatan || "").trim() || null,
    };
  });

  const client = await p.connect();
  let inserted = 0;
  let updated = 0;
  try {
    await client.query("BEGIN");
    for (const item of cleaned) {
      const chk = await client.query("SELECT 1 FROM riwayat_kapasitas_faskes WHERE id_faskes = $1 AND tahun = $2", [item.id_faskes, item.tahun]);
      await client.query(
        `
        INSERT INTO riwayat_kapasitas_faskes (
          id_faskes, tahun, tempat_tidur_total, bor_persen,
          jumlah_spesialis, ringkasan_kapasitas, sumber_data, catatan
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (id_faskes, tahun) DO UPDATE SET
          tempat_tidur_total = EXCLUDED.tempat_tidur_total,
          bor_persen = EXCLUDED.bor_persen,
          jumlah_spesialis = EXCLUDED.jumlah_spesialis,
          ringkasan_kapasitas = EXCLUDED.ringkasan_kapasitas,
          sumber_data = EXCLUDED.sumber_data,
          catatan = EXCLUDED.catatan,
          updated_at = CURRENT_TIMESTAMP
        `,
        [
          item.id_faskes,
          item.tahun,
          item.tempat_tidur_total,
          item.bor_persen,
          item.jumlah_spesialis,
          item.ringkasan_kapasitas,
          item.sumber_data,
          item.catatan,
        ]
      );
      if (chk.rowCount > 0) updated++;
      else inserted++;
    }
    await client.query("COMMIT");
    return { storage: "neon-postgresql", inserted, updated };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

module.exports = async function handler(req, res) {
  const urlObj = new URL(req.url, "http://localhost");
  const apiParam = urlObj.searchParams.get("api");
  const routePath = apiParam ? "/" + apiParam.replace(/^\/+/, "") : urlObj.pathname;
  const method = req.method || "GET";

  try {
    if (method === "GET" && routePath === "/api/health") {
      const p = getPool();
      let dbConnected = false;
      if (p) {
        try {
          await p.query("SELECT 1");
          dbConnected = true;
        } catch (_) {}
      }
      return res.status(200).json({
        status: "ok",
        backend: "vercel-node-neon",
        postgis_configured: dbConnected,
      });
    }

    if (method === "GET" && routePath === "/api/bootstrap") {
      const payload = await getBootstrap();
      return res.status(200).json(payload);
    }

    if (method === "GET" && routePath === "/api/faskes") {
      const p = getPool();
      if (p) {
        const r = await p.query("SELECT * FROM faskes ORDER BY id_faskes");
        return res.status(200).json({ facilities: normalizePdoFacilityRows(r.rows) });
      }
      return res.status(200).json({ facilities: loadCsvFile("faskes_titik_semua.csv") });
    }

    if (method === "GET" && routePath === "/api/kapasitas") {
      return res.status(200).json({ capacityHistory: await getCapacityAll() });
    }

    if (method === "POST" && routePath === "/api/admin/login") {
      const ip = (req.headers["x-forwarded-for"] || "127.0.0.1").split(",")[0].trim();
      const now = Date.now();
      const recent = (loginAttempts.get(ip) || []).filter((t) => now - t < 300000);
      if (recent.length >= 5) {
        return res.status(429).json({ error: "Terlalu banyak percobaan login gagal. Coba lagi dalam 5 menit." });
      }
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const userOk = String(body.username || "").trim() === getAdminUser();
      const passHash = crypto.createHash("sha256").update(String(body.password || ""), "utf8").digest("hex");
      const passOk = passHash === getAdminPasswordHash();
      if (!userOk || !passOk) {
        recent.push(now);
        loginAttempts.set(ip, recent);
        return res.status(401).json({ error: "Username atau password admin salah." });
      }
      loginAttempts.delete(ip);
      const token = createToken(getAdminUser());
      return res.status(200).json({ token, expiresIn: TOKEN_TTL_SEC, username: getAdminUser() });
    }

    if (method === "GET" && routePath === "/api/admin/verify") {
      const auth = requireAdminAuth(req, res);
      if (auth) return res.status(200).json({ authenticated: true, username: auth.sub || "admin" });
      return;
    }

    if (method === "POST" && routePath === "/api/faskes") {
      if (!requireAdminAuth(req, res)) return;
      const body = req.body && typeof req.body === "object" ? req.body : {};
      return res.status(201).json(await upsertFaskes(body));
    }

    if (method === "PUT" && routePath.startsWith("/api/faskes/")) {
      if (!requireAdminAuth(req, res)) return;
      const fid = decodeURIComponent(routePath.slice("/api/faskes/".length));
      const body = req.body && typeof req.body === "object" ? req.body : {};
      return res.status(200).json(await upsertFaskes(body, fid));
    }

    if (method === "DELETE" && routePath.startsWith("/api/faskes/")) {
      if (!requireAdminAuth(req, res)) return;
      const fid = decodeURIComponent(routePath.slice("/api/faskes/".length));
      return res.status(200).json(await deleteFaskes(fid));
    }

    if (method === "POST" && routePath === "/api/kapasitas") {
      if (!requireAdminAuth(req, res)) return;
      const body = req.body && typeof req.body === "object" ? req.body : {};
      return res.status(200).json(await upsertKapasitasBatch([body]));
    }

    if (method === "POST" && routePath === "/api/kapasitas/batch") {
      if (!requireAdminAuth(req, res)) return;
      const body = req.body && typeof req.body === "object" ? req.body : {};
      return res.status(200).json(await upsertKapasitasBatch(body.records || []));
    }

    return res.status(404).json({ error: "Endpoint tidak ditemukan." });
  } catch (err) {
    return res.status(400).json({ error: err.message || "Terjadi kesalahan server." });
  }
};
