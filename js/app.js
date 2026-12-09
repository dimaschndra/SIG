/**
 * app.js
 * Pengendali utama antarmuka WebGIS Rekomendasi Faskes Rujukan Kab. Lampung Timur.
 */
(function () {
  "use strict";

  let appData = null;

  const els = {
    form: document.getElementById("referral-form"),
    selectKecamatan: document.getElementById("select-kecamatan"),
    selectFaskesAsal: document.getElementById("select-faskes-asal"),
    selectPenyakit: document.getElementById("select-penyakit"),
    btnReset: document.getElementById("btn-reset"),
    formHint: document.getElementById("form-hint"),

    recEmpty: document.getElementById("rec-empty-state"),
    recActive: document.getElementById("rec-active-state"),
    recTierPill: document.getElementById("rec-tier-pill"),
    recFacilityName: document.getElementById("rec-facility-name"),
    recFacilityAddress: document.getElementById("rec-facility-address"),
    recClassBadge: document.getElementById("rec-class-badge"),
    recDistance: document.getElementById("rec-distance"),
    recDuration: document.getElementById("rec-duration"),
    recReferralType: document.getElementById("rec-referral-type"),
    recServiceSummary: document.getElementById("rec-service-summary"),
    recReasonsList: document.getElementById("rec-reasons-list"),

    altEmpty: document.getElementById("alt-empty-state"),
    altActive: document.getElementById("alt-active-state"),
    altList: document.getElementById("alt-list"),
    originSummary: document.getElementById("origin-summary"),
    nonSpatialNotice: document.getElementById("non-spatial-notice"),
  };

  function getClassBadgeInfo(kelasFaskes) {
    const k = (kelasFaskes || "").toUpperCase();
    if (k === "A") return { label: "Kelas A", cls: "kelas-a" };
    if (k === "B") return { label: "Kelas B", cls: "kelas-b" };
    if (k === "C") return { label: "Kelas C", cls: "kelas-c" };
    return { label: "FKTP", cls: "kelas-fktp" };
  }

  function populateDropdowns(data) {
    // 24 Kecamatan di Kabupaten Lampung Timur dari batas_kecamatan_lampung_timur.geojson
    const kecList = Array.from(
      new Set(
        (data.kecamatanGeoJSON.features || [])
          .map((f) => f.properties || {})
          .filter((p) => p.kab_kota === "Kabupaten Lampung Timur" && p.nama_kec)
          .map((p) => p.nama_kec)
      )
    ).sort((a, b) => a.localeCompare(b, "id"));

    els.selectKecamatan.innerHTML = '<option value="">Pilih Kecamatan Asal</option>';
    for (const kec of kecList) {
      const opt = document.createElement("option");
      opt.value = kec;
      opt.textContent = kec;
      els.selectKecamatan.appendChild(opt);
    }

    // Kategori Kondisi Penyakit dari matriks_rekomendasi_penyakit.csv
    els.selectPenyakit.innerHTML = '<option value="">Pilih Kategori/Level Penyakit</option>';
    for (const row of data.diseaseMatrix) {
      const opt = document.createElement("option");
      opt.value = row.kategori_kasus;
      opt.textContent = `${row.kategori_kasus} (${row.tingkat_kegawatan})`;
      els.selectPenyakit.appendChild(opt);
    }

    populateFaskesAsal("");
  }

  function populateFaskesAsal(kecamatan) {
    const select = els.selectFaskesAsal;
    if (!kecamatan || !appData) {
      select.innerHTML = '<option value="">Pilih Kecamatan Asal terlebih dahulu</option>';
      select.disabled = true;
      return;
    }

    const pkmList = (appData.facilities || [])
      .filter((f) => f.jenis_faskes === "Puskesmas" && f.kecamatan === kecamatan)
      .sort((a, b) => a.nama_faskes.localeCompare(b.nama_faskes, "id"));

    if (pkmList.length === 0) {
      select.innerHTML = '<option value="">Tidak ada FKTP/Puskesmas terdata di kecamatan ini</option>';
      select.disabled = true;
      return;
    }

    select.disabled = false;
    if (pkmList.length === 1) {
      const p = pkmList[0];
      select.innerHTML = "";
      const opt = document.createElement("option");
      opt.value = p.id_faskes;
      opt.textContent = `${p.nama_faskes} (${p.kategori_faskes})`;
      select.appendChild(opt);
      select.value = p.id_faskes;
    } else {
      select.innerHTML = `<option value="">Pilih Faskes Pertama (${pkmList.length} tersedia)</option>`;
      for (const p of pkmList) {
        const opt = document.createElement("option");
        opt.value = p.id_faskes;
        opt.textContent = `${p.nama_faskes} (${p.kategori_faskes})`;
        select.appendChild(opt);
      }
    }
  }

  function renderNonSpatialNotice(facilities) {
    const missing = facilities.filter((f) => !f.hasValidCoords);
    if (missing.length === 0) {
      els.nonSpatialNotice.classList.add("hidden");
      return;
    }

    const names = missing.map((f) => f.nama_faskes).join(", ");
    els.nonSpatialNotice.innerHTML = `
      <strong>Informasi Kelengkapan Spasial:</strong> ${missing.length} faskes (${names})
      memiliki status <em>koordinat belum dilengkapi</em> sehingga tidak diplot sebagai titik di peta, namun tetap terbaca pada data non-spasial.
    `;
    els.nonSpatialNotice.classList.remove("hidden");
  }

  function renderRecommendation(result) {
    const { primary, alternatives, originPuskesmasList, referralType, reasons, diseaseRow } =
      result;
    const fac = primary.facility;
    const badge = getClassBadgeInfo(fac.kelas_faskes);

    // Card 2: Rekomendasi Utama
    els.recEmpty.classList.add("hidden");
    els.recActive.classList.remove("hidden");

    els.recTierPill.textContent =
      primary.hops.length > 2 ? `Berjenjang (${primary.hops.length - 1} Tahap)` : "Langsung / 1 Tahap";
    els.recTierPill.classList.remove("hidden");

    els.recFacilityName.textContent = fac.nama_faskes;
    els.recFacilityName.classList.add("clickable-rec-link");
    els.recFacilityName.title = "Klik untuk fokus ke RS ini di peta";
    els.recFacilityName.onclick = () => window.WebGISMapManager.focusFacility(fac.id_faskes);
    els.recFacilityAddress.textContent = `${fac.alamat || "-"} (${fac.kab_kota || "-"})`;

    els.recClassBadge.textContent = badge.label;
    els.recClassBadge.className = `badge-class ${badge.cls}`;

    if (primary.isLocal) {
      els.recDistance.textContent = "0 km (Setempat)";
      els.recDuration.textContent = "Layanan Lokal";
    } else {
      els.recDistance.textContent = `${primary.totalKm} km`;
      els.recDuration.textContent = `~${Math.round(primary.totalMenit)} menit`;
    }

    els.recReferralType.innerHTML = "";
    const typeSpan = document.createElement("div");
    typeSpan.textContent = referralType;
    typeSpan.style.marginBottom = "4px";
    els.recReferralType.appendChild(typeSpan);

    if (primary.hops && primary.hops.length > 0) {
      const chipsWrap = document.createElement("div");
      chipsWrap.className = "rec-hop-chips";
      primary.hops.forEach((hopId, idx) => {
        const hopName = (primary.hopNames && primary.hopNames[idx]) || hopId;
        const hopBtn = document.createElement("button");
        hopBtn.type = "button";
        hopBtn.className = "rec-hop-btn";
        hopBtn.textContent = hopName;
        hopBtn.title = "Klik untuk melihat faskes ini di peta";
        hopBtn.addEventListener("click", () => window.WebGISMapManager.focusFacility(hopId));
        chipsWrap.appendChild(hopBtn);

        if (idx < primary.hops.length - 1 && primary.segments && primary.segments[idx]) {
          const seg = primary.segments[idx];
          const segBtn = document.createElement("button");
          segBtn.type = "button";
          segBtn.className = `rec-seg-btn ${idx === 0 ? "seg-1" : "seg-2"}`;
          segBtn.textContent = `→ Tahap ${idx + 1} (${seg.jarak_km} km)`;
          segBtn.title = "Klik untuk menyorot jalur tahap ini di peta";
          segBtn.addEventListener("click", () => window.WebGISMapManager.focusRouteSegment(idx));
          chipsWrap.appendChild(segBtn);
        }
      });
      els.recReferralType.appendChild(chipsWrap);
    }

    els.recServiceSummary.innerHTML = `
      <strong>Kesimpulan Layanan:</strong> ${diseaseRow.tipe_layanan}.
      ${diseaseRow.catatan_klinis ? `<br/><span>${diseaseRow.catatan_klinis}</span>` : ""}
    `;

    els.recReasonsList.innerHTML = "";
    for (const reason of reasons) {
      const li = document.createElement("li");
      li.textContent = reason;
      els.recReasonsList.appendChild(li);
    }

    // Card 3: Faskes Alternatif & Ringkasan Asal
    els.altEmpty.classList.add("hidden");
    els.altActive.classList.remove("hidden");

    els.altList.innerHTML = "";
    if (alternatives.length === 0) {
      els.altList.innerHTML =
        '<div class="alt-meta">Tidak ada faskes alternatif lain untuk kategori ini di jalur langsung.</div>';
    } else {
      for (const alt of alternatives) {
        const altBadge = getClassBadgeInfo(alt.facility.kelas_faskes);
        const card = document.createElement("div");
        card.className = "alt-card";
        card.title = "Klik untuk melihat lokasi di peta";
        card.innerHTML = `
          <div>
            <div class="alt-name">${alt.facility.nama_faskes}</div>
            <div class="alt-meta">
              ${alt.isLocal ? "Faskes setempat" : `${alt.totalKm} km | ~${Math.round(alt.totalMenit)} menit`}
              | ${alt.facility.kab_kota}
            </div>
          </div>
          <span class="badge-class ${altBadge.cls}">${altBadge.label}</span>
        `;
        card.addEventListener("click", () => {
          window.WebGISMapManager.focusFacility(alt.facility.id_faskes);
        });
        els.altList.appendChild(card);
      }
    }

    els.originSummary.innerHTML = "";
    for (const pkm of originPuskesmasList) {
      const item = document.createElement("div");
      item.className = "origin-item";
      item.innerHTML = `
        <strong>${pkm.nama_faskes} (${pkm.kategori_faskes})</strong>
        <span>${pkm.alamat} | Status koordinat: ${pkm.status_koordinat}</span>
      `;
      els.originSummary.appendChild(item);
    }
  }

  function resetUI() {
    els.form.reset();
    populateFaskesAsal("");
    els.formHint.textContent = "";

    els.recActive.classList.add("hidden");
    els.recTierPill.classList.add("hidden");
    els.recEmpty.classList.remove("hidden");

    els.altActive.classList.add("hidden");
    els.altEmpty.classList.remove("hidden");

    if (appData) {
      window.WebGISMapManager.resetView(appData.facilities);
    }
  }

  function setupTabs() {
    const btns = document.querySelectorAll(".nav-tab-btn");
    const panels = {
      beranda: document.getElementById("tab-beranda"),
      map: document.getElementById("tab-map"),
      timeseries: document.getElementById("tab-timeseries"),
      admin: document.getElementById("tab-admin"),
    };

    const activateTab = (target) => {
      btns.forEach((b) => b.classList.toggle("active", b.dataset.tab === target));
      Object.entries(panels).forEach(([key, panel]) => {
        if (!panel) return;
        if (key === target) {
          panel.classList.remove("hidden");
          panel.classList.add("active");
        } else {
          panel.classList.add("hidden");
          panel.classList.remove("active");
        }
      });
      if (target === "map" && window.WebGISMapManager && window.WebGISMapManager.invalidateSize) {
        setTimeout(() => window.WebGISMapManager.invalidateSize(), 80);
      }
    };

    btns.forEach((btn) => {
      btn.addEventListener("click", () => activateTab(btn.dataset.tab));
    });

    document.querySelectorAll("[data-go-tab]").forEach((cta) => {
      cta.addEventListener("click", () => activateTab(cta.dataset.goTab));
    });
  }

  async function syncAllViews(offlineOnly) {
    if (!offlineOnly) {
      appData = await window.WebGISDataLoader.loadAllData();
    }
    populateDropdowns(appData);
    renderNonSpatialNotice(appData.facilities);
    window.WebGISMapManager.resetView(appData.facilities);
    if (window.WebGISTimeSeries) window.WebGISTimeSeries.refresh(appData);
    if (window.WebGISAdminDashboard) window.WebGISAdminDashboard.refresh(appData);
  }

  function setupLegendToggle() {
    const legendBox = document.getElementById("map-legend");
    const legendBody = document.getElementById("legend-items-body");
    const toggleBtn = document.getElementById("btn-toggle-legend");
    if (!legendBox || !legendBody || !toggleBtn) return;

    toggleBtn.addEventListener("click", () => {
      const isHidden = legendBody.classList.toggle("hidden");
      legendBox.classList.toggle("collapsed", isHidden);
      toggleBtn.setAttribute("aria-expanded", String(!isHidden));
      const label = isHidden ? "Tampilkan legenda" : "Sembunyikan legenda";
      toggleBtn.setAttribute("aria-label", label);
      toggleBtn.setAttribute("title", label);
    });
  }

  async function init() {
    try {
      setupTabs();
      setupLegendToggle();
      appData = await window.WebGISDataLoader.loadAllData();
      populateDropdowns(appData);
      renderNonSpatialNotice(appData.facilities);
      window.WebGISMapManager.initMap(appData);
      if (window.WebGISTimeSeries) window.WebGISTimeSeries.init(appData);
      if (window.WebGISAdminDashboard) window.WebGISAdminDashboard.init(appData, syncAllViews);

      els.selectKecamatan.addEventListener("change", () => {
        populateFaskesAsal(els.selectKecamatan.value);
        els.formHint.textContent = "";
      });

      els.form.addEventListener("submit", (e) => {
        e.preventDefault();
        const originKecamatan = els.selectKecamatan.value;
        const originFacilityId = els.selectFaskesAsal.value;
        const kategoriKasus = els.selectPenyakit.value;

        if (!originKecamatan || !originFacilityId || !kategoriKasus) {
          els.formHint.textContent =
            "Silakan pilih Kecamatan Asal, Faskes Pertama, dan Kategori Kondisi Penyakit terlebih dahulu.";
          return;
        }
        els.formHint.textContent = "";

        const result = window.WebGISReferralEngine.recommend({
          originKecamatan,
          originFacilityId,
          kategoriKasus,
          facilities: appData.facilities,
          routesGeoJSON: appData.routesGeoJSON,
          diseaseMatrix: appData.diseaseMatrix,
          sirsServices: appData.sirsServices,
        });

        if (!result) {
          els.formHint.textContent =
            "Tidak ditemukan rute atau fasilitas yang sesuai pada dataset.";
          return;
        }

        renderRecommendation(result);
        window.WebGISMapManager.highlightRecommendation(result, appData.facilities);
      });

      els.btnReset.addEventListener("click", resetUI);
    } catch (err) {
      console.error(err);
      els.formHint.textContent =
        "Gagal memuat data WebGIS. Pastikan aplikasi dijalankan melalui server HTTP (bukan file://).";
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
