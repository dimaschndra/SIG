/**
 * timeSeries.js
 * Pengendali halaman Time Series Kapasitas Faskes Rujukan (Non-Real-Time).
 * Menampilkan data historis terverifikasi; nilai kosong ditampilkan sebagai "Belum terdata".
 */
window.WebGISTimeSeries = (function () {
  "use strict";

  let state = {
    appData: null,
  };

  function getEl(id) {
    return document.getElementById(id);
  }

  function renderValueOrEmpty(val, suffix) {
    if (val === null || val === undefined || String(val).trim() === "") {
      return '<span class="pill-status pill-muted">Belum terdata</span>';
    }
    return `${val}${suffix ? " " + suffix : ""}`;
  }

  function populateFilterOptions(appData) {
    const faskesSelect = getEl("ts-filter-faskes");
    const tahunSelect = getEl("ts-filter-tahun");
    if (!faskesSelect || !tahunSelect) return;

    const prevFaskes = faskesSelect.value;
    const prevTahun = tahunSelect.value;

    const sortedFac = [...(appData.facilities || [])].sort((a, b) =>
      a.nama_faskes.localeCompare(b.nama_faskes, "id")
    );
    faskesSelect.innerHTML = '<option value="">Semua Faskes</option>';
    for (const f of sortedFac) {
      const opt = document.createElement("option");
      opt.value = f.id_faskes;
      opt.textContent = f.nama_faskes;
      faskesSelect.appendChild(opt);
    }
    faskesSelect.value = prevFaskes;

    const years = Array.from(
      new Set((appData.capacityHistory || []).map((r) => String(r.tahun)).filter(Boolean))
    ).sort((a, b) => Number(b) - Number(a));
    tahunSelect.innerHTML = '<option value="">Semua Tahun</option>';
    for (const y of years) {
      const opt = document.createElement("option");
      opt.value = y;
      opt.textContent = y;
      tahunSelect.appendChild(opt);
    }
    tahunSelect.value = prevTahun;
  }

  function render() {
    const appData = state.appData;
    if (!appData) return;

    const kelasFilter = (getEl("ts-filter-kelas") || {}).value || "";
    const faskesFilter = (getEl("ts-filter-faskes") || {}).value || "";
    const tahunFilter = (getEl("ts-filter-tahun") || {}).value || "";

    const facById = new Map((appData.facilities || []).map((f) => [f.id_faskes, f]));
    const rows = (appData.capacityHistory || []).filter((r) => {
      const fac = facById.get(r.id_faskes) || {};
      if (kelasFilter && (fac.kelas_faskes || "").toUpperCase() !== kelasFilter) return false;
      if (faskesFilter && r.id_faskes !== faskesFilter) return false;
      if (tahunFilter && String(r.tahun) !== tahunFilter) return false;
      return true;
    });

    // KPI Cards
    const kpiRec = getEl("ts-kpi-records");
    const kpiTT = getEl("ts-kpi-tt");
    const kpiYears = getEl("ts-kpi-years");

    if (kpiRec) kpiRec.textContent = `${rows.length} catatan`;
    const ttNums = rows
      .map((r) => (r.tempat_tidur_total !== "" && r.tempat_tidur_total != null ? Number(r.tempat_tidur_total) : NaN))
      .filter((n) => Number.isFinite(n));
    if (kpiTT) {
      kpiTT.textContent = ttNums.length > 0 ? `${ttNums.reduce((a, b) => a + b, 0).toLocaleString("id-ID")} TT` : "Belum terdata";
    }
    const years = Array.from(new Set(rows.map((r) => Number(r.tahun)).filter(Number.isFinite))).sort((a, b) => a - b);
    if (kpiYears) {
      kpiYears.textContent = years.length === 0 ? "Belum terdata" : years.length === 1 ? `${years[0]}` : `${years[0]} – ${years[years.length - 1]}`;
    }

    // Chart bars
    const chartEl = getEl("ts-chart-container");
    if (chartEl) {
      const chartRows = rows
        .filter((r) => r.tempat_tidur_total !== "" && r.tempat_tidur_total != null && Number(r.tempat_tidur_total) > 0)
        .sort((a, b) => Number(b.tempat_tidur_total) - Number(a.tempat_tidur_total))
        .slice(0, 14);

      if (chartRows.length === 0) {
        chartEl.innerHTML = '<div class="page-sub">Belum ada data kapasitas tempat tidur untuk filter ini.</div>';
      } else {
        const maxTT = Math.max(...chartRows.map((r) => Number(r.tempat_tidur_total)), 1);
        chartEl.innerHTML = chartRows
          .map((r) => {
            const fac = facById.get(r.id_faskes) || {};
            const name = r.nama_faskes || fac.nama_faskes || r.id_faskes;
            const tt = Number(r.tempat_tidur_total);
            const pct = Math.max(4, Math.round((tt / maxTT) * 100));
            return `
              <div class="ts-bar-row">
                <div class="ts-bar-label" title="${name} (${r.tahun})">${name} (${r.tahun})</div>
                <div class="ts-bar-track"><div class="ts-bar-fill" style="width:${pct}%"></div></div>
                <div class="ts-bar-val">${tt} TT</div>
              </div>
            `;
          })
          .join("");
      }
    }

    // Table
    const tbody = getEl("ts-table-body");
    if (tbody) {
      if (rows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#64748b;">Tidak ada catatan kapasitas yang cocok dengan filter.</td></tr>';
        return;
      }
      tbody.innerHTML = rows
        .map((r) => {
          const fac = facById.get(r.id_faskes) || {};
          const name = r.nama_faskes || fac.nama_faskes || r.id_faskes;
          const kelas = fac.kelas_faskes ? (fac.kelas_faskes === "FKTP" ? "FKTP" : `Kelas ${fac.kelas_faskes}`) : "Belum terdata";
          return `
            <tr>
              <td><strong>${r.tahun}</strong></td>
              <td>${name}</td>
              <td>${kelas}</td>
              <td>${renderValueOrEmpty(r.tempat_tidur_total, "TT")}</td>
              <td>${renderValueOrEmpty(r.bor_persen, "%")}</td>
              <td>${renderValueOrEmpty(r.jumlah_spesialis, "dokter")}</td>
              <td>${r.sumber_data || '<span class="pill-status pill-muted">Belum terdata</span>'}</td>
            </tr>
          `;
        })
        .join("");
    }
  }

  function init(appData) {
    state.appData = appData;
    populateFilterOptions(appData);
    ["ts-filter-kelas", "ts-filter-faskes", "ts-filter-tahun"].forEach((id) => {
      const el = getEl(id);
      if (el) el.addEventListener("change", render);
    });
    render();
  }

  function refresh(appData) {
    state.appData = appData;
    populateFilterOptions(appData);
    render();
  }

  return { init, refresh };
})();
