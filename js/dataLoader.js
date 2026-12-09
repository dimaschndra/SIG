/**
 * dataLoader.js
 * Memuat dataset GeoJSON & CSV dari backend API (jika tersedia) atau fallback
 * langsung ke folder lokal data/.
 */
window.WebGISDataLoader = (function () {
  "use strict";

  /**
   * Parser CSV standar RFC-4180 (mendukung tanda kutip dan koma di dalam field).
   */
  function parseCSV(text) {
    const cleanText = text.replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < cleanText.length; i++) {
      const ch = cleanText[i];
      const next = cleanText[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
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
    }

    if (field.length > 0 || row.length > 0) {
      row.push(field.trim());
      rows.push(row);
    }

    if (rows.length === 0) return [];
    const headers = rows[0];
    return rows
      .slice(1)
      .filter((r) => r.some((cell) => cell !== ""))
      .map((r) => {
        const obj = {};
        headers.forEach((h, idx) => {
          obj[h] = r[idx] !== undefined ? r[idx] : "";
        });
        return obj;
      });
  }

  async function fetchJSON(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Gagal memuat ${url} (${res.status})`);
    return res.json();
  }

  async function fetchCSV(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Gagal memuat ${url} (${res.status})`);
    const txt = await res.text();
    return parseCSV(txt);
  }

  function normalizeFacility(row) {
    const lat = row.latitude !== "" ? Number.parseFloat(row.latitude) : NaN;
    const lon = row.longitude !== "" ? Number.parseFloat(row.longitude) : NaN;
    const hasValidCoords = Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0 && lon !== 0;

    return {
      ...row,
      tempat_tidur_total: Number.parseInt(row.tempat_tidur_total || "0", 10) || 0,
      tempat_tidur_reguler: Number.parseInt(row.tempat_tidur_reguler || "0", 10) || 0,
      poli_dalam: row.poli_dalam === "1",
      poli_anak: row.poli_anak === "1",
      poli_obgyn: row.poli_obgyn === "1",
      poli_bedah: row.poli_bedah === "1",
      poli_jantung: row.poli_jantung === "1",
      hemodialisa: row.hemodialisa === "1",
      poli_saraf: row.poli_saraf === "1",
      lat: hasValidCoords ? lat : null,
      lon: hasValidCoords ? lon : null,
      hasValidCoords,
      status_koordinat: hasValidCoords
        ? row.status_koordinat || "TERVERIFIKASI"
        : "Koordinat belum dilengkapi",
    };
  }

  async function loadAllData() {
    // Coba endpoint API relatif (mendukung root maupun subfolder) + fallback index.php?api=
    for (const apiUrl of ["api/bootstrap", "index.php?api=/api/bootstrap"]) {
      try {
        const apiRes = await fetch(apiUrl, { headers: { Accept: "application/json" } });
        const ct = (apiRes.headers.get("Content-Type") || "").toLowerCase();
        if (apiRes.ok && ct.includes("application/json")) {
          const payload = await apiRes.json();
          if (payload && payload.facilities && payload.routesGeoJSON) {
            payload.facilities = payload.facilities.map(normalizeFacility);
            payload.capacityHistory = payload.capacityHistory || [];
            payload.dataSource = payload.source || "api";
            return payload;
          }
        }
      } catch (_) {
        // Lanjut ke kandidat berikutnya atau fallback folder data/
      }
    }

    const [
      wilayahGeoJSON,
      kecamatanGeoJSON,
      facilitiesRaw,
      routesGeoJSON,
      diseaseMatrix,
      sirsServices,
      capacityHistory,
    ] = await Promise.all([
      fetchJSON("data/batas_administrasi_wilayah.geojson"),
      fetchJSON("data/batas_kecamatan_lampung_timur.geojson"),
      fetchCSV("data/faskes_titik_semua.csv"),
      fetchJSON("data/rute_alur_rujukan.geojson"),
      fetchCSV("data/matriks_rekomendasi_penyakit.csv"),
      fetchCSV("data/layanan_sirs_rs.csv").catch(() => []),
      fetchCSV("data/riwayat_kapasitas_faskes.csv").catch(() => []),
    ]);

    const facilities = facilitiesRaw.map(normalizeFacility);

    return {
      wilayahGeoJSON,
      kecamatanGeoJSON,
      facilities,
      routesGeoJSON,
      diseaseMatrix,
      sirsServices,
      capacityHistory,
      dataSource: "static-data-folder",
    };
  }

  return {
    loadAllData,
    parseCSV,
    normalizeFacility,
  };
})();
