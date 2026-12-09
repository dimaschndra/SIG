/**
 * adminDashboard.js
 * Mengelola tab Dashboard Admin:
 * - 3 kartu ringkasan (Total Faskes, Kelengkapan Koordinat Riil, Periode Kapasitas)
 * - Tabel daftar faskes dengan pencarian, filter kecamatan, filter kelas, & tombol Edit
 * - Form Tambah / Edit Faskes & Input/Update Kapasitas per Tahun/Periode
 * - Upload CSV Update Time Series Kapasitas + Template Download + Pratinjau Validasi + Batch UPSERT
 */
window.WebGISAdminDashboard = (function () {
  "use strict";

  const OFFLINE_STORAGE_KEY = "webgis_lamtim_offline_updates_v1";
  const TOKEN_KEY = "webgis_admin_token_v1";
  const PAGE_SIZE = 10;

  let state = {
    appData: null,
    onDataSynced: null,
    editingId: null,
    parsedCsvRows: [],
    adminToken: sessionStorage.getItem(TOKEN_KEY) || "",
    currentPage: 1,
    pickerMap: null,
    pickerMarker: null,
  };

  function el(id) {
    return document.getElementById(id);
  }

  async function apiFetch(apiPath, options) {
    const cleanRel = apiPath.replace(/^\/+/, "");
    const res = await fetch(cleanRel, options);
    const ct = (res.headers.get("Content-Type") || "").toLowerCase();
    if (res.status === 404 || (!ct.includes("application/json") && res.status >= 400)) {
      return fetch(`index.php?api=${encodeURIComponent(apiPath)}`, options);
    }
    return res;
  }

  function getAuthHeaders() {
    const headers = { "Content-Type": "application/json" };
    if (state.adminToken) {
      headers.Authorization = `Bearer ${state.adminToken}`;
    }
    return headers;
  }

  function setAuthenticatedUI(isAuth, username) {
    const gate = el("admin-login-gate");
    const ws = el("admin-workspace");
    if (!gate || !ws) return;
    if (isAuth) {
      gate.classList.add("hidden");
      ws.classList.remove("hidden");
      const userLbl = el("admin-session-user");
      if (userLbl) userLbl.textContent = `Masuk sebagai: ${username || "admin"} (Sesi terproteksi token)`;
    } else {
      gate.classList.remove("hidden");
      ws.classList.add("hidden");
    }
  }

  async function checkExistingSession() {
    if (!state.adminToken) {
      setAuthenticatedUI(false);
      return;
    }
    try {
      const res = await apiFetch("/api/admin/verify", {
        headers: { Authorization: `Bearer ${state.adminToken}` },
      });
      if (!res.ok) throw new Error("expired");
      const data = await res.json();
      setAuthenticatedUI(true, data.username);
    } catch (_) {
      state.adminToken = "";
      sessionStorage.removeItem(TOKEN_KEY);
      setAuthenticatedUI(false);
    }
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    hideStatus("admin-login-status");
    const username = el("adm-login-user").value.trim();
    const password = el("adm-login-pass").value;

    try {
      const res = await apiFetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const ct = (res.headers.get("Content-Type") || "").toLowerCase();
      if (!ct.includes("application/json")) {
        throw new Error("Non-JSON response");
      }
      const json = await res.json();
      if (!res.ok) {
        showStatus("admin-login-status", json.error || "Login gagal.", true);
        return;
      }
      state.adminToken = json.token;
      sessionStorage.setItem(TOKEN_KEY, json.token);
      el("admin-login-form").reset();
      setAuthenticatedUI(true, json.username);
    } catch (_) {
      showStatus(
        "admin-login-status",
        "Server PHP API tidak aktif. Jalankan lewat Laragon/Apache atau `php -S 127.0.0.1:8080 index.php` (bukan Live Server / file://).",
        true
      );
    }
  }

  function handleLogout() {
    state.adminToken = "";
    sessionStorage.removeItem(TOKEN_KEY);
    setAuthenticatedUI(false);
    hideStatus("admin-login-status");
  }

  function showStatus(boxId, message, isError) {
    const box = el(boxId);
    if (!box) return;
    box.textContent = message;
    box.className = `admin-status ${isError ? "err" : "ok"}`;
    box.classList.remove("hidden");
  }

  function hideStatus(boxId) {
    const box = el(boxId);
    if (box) box.classList.add("hidden");
  }

  function renderSummaryCards() {
    const facilities = state.appData.facilities || [];
    const cap = state.appData.capacityHistory || [];
    const validCoords = facilities.filter((f) => f.hasValidCoords).length;
    const missingCoords = facilities.length - validCoords;

    el("admin-kpi-total").textContent = `${facilities.length} Faskes`;
    const rsCount = facilities.filter((f) => f.jenis_faskes !== "Puskesmas").length;
    const pkmCount = facilities.length - rsCount;
    el("admin-kpi-total-sub").textContent = `${pkmCount} Puskesmas (FKTP) & ${rsCount} Rumah Sakit`;

    el("admin-kpi-coords").textContent = `${validCoords} / ${facilities.length} Valid`;
    el("admin-kpi-coords-sub").textContent =
      missingCoords === 0
        ? "Semua faskes memiliki koordinat riil"
        : `${missingCoords} faskes koordinatnya belum dilengkapi`;

    const years = Array.from(new Set(cap.map((r) => Number(r.tahun)).filter(Number.isFinite))).sort((a, b) => a - b);
    el("admin-kpi-periods").textContent =
      years.length === 0 ? "Belum terdata" : years.length === 1 ? `${years[0]}` : `${years[0]} – ${years[years.length - 1]}`;
    el("admin-kpi-periods-sub").textContent = `${cap.length} catatan kapasitas terverifikasi (non-real-time)`;
  }

  function populateKecFilter() {
    const sel = el("admin-filter-kec");
    if (!sel) return;
    const prev = sel.value;
    const kecs = Array.from(
      new Set((state.appData.facilities || []).map((f) => f.kecamatan).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, "id"));
    sel.innerHTML = '<option value="">Semua Kecamatan/Wilayah</option>';
    for (const k of kecs) {
      const opt = document.createElement("option");
      opt.value = k;
      opt.textContent = k;
      sel.appendChild(opt);
    }
    sel.value = prev;

    // Isi dropdown Kecamatan pada form Tambah/Edit Admin sesuai 24 kecamatan user
    const admKecSel = el("adm-kecamatan");
    if (admKecSel) {
      const prevAdm = admKecSel.value;
      const lamtimKecs = Array.from(
        new Set(
          ((state.appData.kecamatanGeoJSON && state.appData.kecamatanGeoJSON.features) || [])
            .map((f) => f.properties || {})
            .filter((p) => p.kab_kota === "Kabupaten Lampung Timur" && p.nama_kec)
            .map((p) => p.nama_kec)
        )
      ).sort((a, b) => a.localeCompare(b, "id"));

      const extraKecs = Array.from(
        new Set(
          (state.appData.facilities || [])
            .map((f) => (f.kecamatan || "").trim())
            .filter((k) => k && !lamtimKecs.some((lk) => lk.toLowerCase() === k.toLowerCase()))
        )
      ).sort((a, b) => a.localeCompare(b, "id"));

      admKecSel.innerHTML = '<option value="">Pilih Kecamatan</option>';
      for (const k of lamtimKecs) {
        const opt = document.createElement("option");
        opt.value = k;
        opt.textContent = k;
        admKecSel.appendChild(opt);
      }
      if (extraKecs.length > 0) {
        const grp = document.createElement("optgroup");
        grp.label = "Wilayah Lintas Batas";
        for (const k of extraKecs) {
          const opt = document.createElement("option");
          opt.value = k;
          opt.textContent = k;
          grp.appendChild(opt);
        }
        admKecSel.appendChild(grp);
      }
      if (prevAdm) admKecSel.value = prevAdm;
    }
  }

  function renderFacilityTable() {
    const tbody = el("admin-faskes-tbody");
    if (!tbody) return;

    const q = (el("admin-search-faskes").value || "").trim().toLowerCase();
    const kec = el("admin-filter-kec").value || "";
    const kelas = el("admin-filter-kelas").value || "";

    const rows = (state.appData.facilities || []).filter((f) => {
      if (q && !(f.nama_faskes || "").toLowerCase().includes(q) && !(f.id_faskes || "").toLowerCase().includes(q)) {
        return false;
      }
      if (kec && f.kecamatan !== kec) return false;
      if (kelas && (f.kelas_faskes || "").toUpperCase() !== kelas) return false;
      return true;
    });

    const totalRows = rows.length;
    const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
    if (state.currentPage > totalPages) state.currentPage = totalPages;
    if (state.currentPage < 1) state.currentPage = 1;

    const pageInfo = el("admin-page-info");
    const prevBtn = el("btn-admin-prev");
    const nextBtn = el("btn-admin-next");
    if (pageInfo) {
      pageInfo.textContent = `Halaman ${state.currentPage} dari ${totalPages} (${totalRows} faskes)`;
    }
    if (prevBtn) prevBtn.disabled = state.currentPage <= 1;
    if (nextBtn) nextBtn.disabled = state.currentPage >= totalPages;

    if (totalRows === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#64748b;">Tidak ada faskes yang cocok.</td></tr>';
      return;
    }

    const startIdx = (state.currentPage - 1) * PAGE_SIZE;
    const pageRows = rows.slice(startIdx, startIdx + PAGE_SIZE);

    tbody.innerHTML = pageRows
      .map((f, idx) => {
        const coordText = f.hasValidCoords
          ? `${f.lat.toFixed(5)}, ${f.lon.toFixed(5)}`
          : '<span class="pill-status pill-warn">Belum terdata</span>';
        const statusPill = f.hasValidCoords
          ? '<span class="pill-status pill-ok">Koordinat Terdata</span>'
          : '<span class="pill-status pill-warn">Perlu Dilengkapi</span>';
        const kelasLabel = f.kelas_faskes === "FKTP" ? "FKTP" : `Kelas ${f.kelas_faskes || "-"}`;
        return `
          <tr>
            <td>${startIdx + idx + 1}</td>
            <td><strong>${f.nama_faskes}</strong><br/><span style="color:#64748b;font-size:11px;">${f.id_faskes}</span></td>
            <td>${kelasLabel}<br/><span style="color:#64748b;font-size:11px;">${f.kecamatan || "-"}, ${f.kab_kota || "-"}</span></td>
            <td style="font-family:monospace;font-size:11px;">${coordText}</td>
            <td>${statusPill}</td>
            <td>
              <div class="action-btn-group">
                <button type="button" class="btn btn-secondary btn-sm btn-edit-faskes" data-id="${f.id_faskes}">Edit</button>
                <button type="button" class="btn btn-danger btn-sm btn-delete-faskes" data-id="${f.id_faskes}" data-name="${f.nama_faskes}">Hapus</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll(".btn-edit-faskes").forEach((btn) => {
      btn.addEventListener("click", () => loadFacilityToForm(btn.dataset.id));
    });
    tbody.querySelectorAll(".btn-delete-faskes").forEach((btn) => {
      btn.addEventListener("click", () => handleDeleteFacility(btn.dataset.id, btn.dataset.name));
    });
  }

  async function handleDeleteFacility(idFaskes, namaFaskes) {
    if (!idFaskes) return;
    const ok = window.confirm(
      `Yakin ingin menghapus "${namaFaskes}" (${idFaskes})?\nData rute terkait dan riwayat kapasitas faskes ini juga akan dihapus.`
    );
    if (!ok) return;

    try {
      const res = await apiFetch(`/api/faskes/${encodeURIComponent(idFaskes)}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        handleLogout();
        showStatus("admin-login-status", "Sesi admin berakhir. Silakan login kembali.", true);
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menghapus faskes.");

      if (state.editingId === idFaskes) resetForm();
      if (state.onDataSynced) await state.onDataSynced();
      window.alert(`Faskes "${namaFaskes}" (${idFaskes}) berhasil dihapus dari ${json.storage || "database"}.`);
    } catch (err) {
      // Offline fallback jika server API tidak terjangkau
      state.appData.facilities = (state.appData.facilities || []).filter((f) => f.id_faskes !== idFaskes);
      state.appData.capacityHistory = (state.appData.capacityHistory || []).filter((c) => c.id_faskes !== idFaskes);
      if (state.onDataSynced) await state.onDataSynced(true);
      window.alert(`Faskes "${namaFaskes}" dihapus secara lokal (${err.message}).`);
    }
  }

  function resetForm() {
    state.editingId = null;
    el("admin-faskes-form").reset();
    el("adm-id-faskes").value = "";
    const titleEl = el("admin-form-title");
    if (titleEl) titleEl.textContent = "Form Tambah Faskes";
    el("admin-form-mode-badge").textContent = "Mode: Tambah Baru";
    hideStatus("admin-form-status");
    syncPickerFromInputs();
  }

  function loadFacilityToForm(idFaskes) {
    const f = (state.appData.facilities || []).find((x) => x.id_faskes === idFaskes);
    if (!f) return;

    state.editingId = f.id_faskes;
    const titleEl = el("admin-form-title");
    if (titleEl) titleEl.textContent = "Form Edit Faskes";
    el("admin-form-mode-badge").textContent = `Mode: Edit (${f.id_faskes})`;
    el("adm-id-faskes").value = f.id_faskes;
    el("adm-kode-sirs").value = f.kode_sirs && f.kode_sirs !== "-" ? f.kode_sirs : "";
    el("adm-nama-faskes").value = f.nama_faskes || "";
    el("adm-kategori").value = f.kategori_faskes || "Puskesmas Non-Rawat Inap";
    el("adm-kelas").value = (f.kelas_faskes || "FKTP").toUpperCase();
    el("adm-kecamatan").value = f.kecamatan || "";
    el("adm-kabkota").value = f.kab_kota || "Kab. Lampung Timur";
    el("adm-alamat").value = f.alamat || "";
    el("adm-lat").value = f.hasValidCoords ? f.lat : "";
    el("adm-lon").value = f.hasValidCoords ? f.lon : "";
    el("adm-layanan").value = f.layanan_unggulan || "";

    // Clear capacity inputs so admin chooses target year intentionally
    el("adm-kap-tahun").value = "";
    el("adm-kap-tt").value = "";
    el("adm-kap-bor").value = "";
    el("adm-kap-spesialis").value = "";
    el("adm-kap-sumber").value = "";
    hideStatus("admin-form-status");
    toggleAdminEditorView(true);
  }

  function saveOfflineFallback(facObj, capObj) {
    try {
      const saved = JSON.parse(localStorage.getItem(OFFLINE_STORAGE_KEY) || "{}");
      saved.facilities = saved.facilities || {};
      saved.capacity = saved.capacity || [];
      if (facObj) saved.facilities[facObj.id_faskes] = facObj;
      if (capObj) {
        saved.capacity = saved.capacity.filter(
          (c) => !(c.id_faskes === capObj.id_faskes && String(c.tahun) === String(capObj.tahun))
        );
        saved.capacity.push(capObj);
      }
      localStorage.setItem(OFFLINE_STORAGE_KEY, JSON.stringify(saved));
    } catch (_) {}
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    hideStatus("admin-form-status");

    const nama = el("adm-nama-faskes").value.trim();
    const kecamatan = el("adm-kecamatan").value.trim();
    if (!nama || !kecamatan) {
      showStatus("admin-form-status", "Nama Faskes dan Kecamatan wajib diisi.", true);
      return;
    }

    const latRaw = el("adm-lat").value.trim();
    const lonRaw = el("adm-lon").value.trim();
    if ((latRaw && !lonRaw) || (!latRaw && lonRaw)) {
      showStatus("admin-form-status", "Latitude dan Longitude harus diisi berpasangan atau dikosongkan keduanya.", true);
      return;
    }

    const kelas = el("adm-kelas").value;
    const faskesPayload = {
      id_faskes: state.editingId || "",
      kode_sirs: el("adm-kode-sirs").value.trim() || "-",
      nama_faskes: nama,
      kategori_faskes: el("adm-kategori").value,
      kelas_faskes: kelas,
      jenis_faskes: kelas === "FKTP" ? "Puskesmas" : "RSU",
      kecamatan,
      kab_kota: el("adm-kabkota").value,
      alamat: el("adm-alamat").value.trim(),
      latitude: latRaw,
      longitude: lonRaw,
      layanan_unggulan: el("adm-layanan").value.trim(),
      tempat_tidur_total: el("adm-kap-tt").value.trim() || undefined,
    };

    const kapTahun = el("adm-kap-tahun").value.trim();
    const kapTT = el("adm-kap-tt").value.trim();
    const kapBOR = el("adm-kap-bor").value.trim();
    const kapSpes = el("adm-kap-spesialis").value.trim();
    const kapSumber = el("adm-kap-sumber").value.trim();

    if (kapTahun && !kapSumber) {
      showStatus("admin-form-status", "Sumber Verifikasi Kapasitas wajib diisi jika Tahun/Periode diisi.", true);
      return;
    }

    const confirmMsg = state.editingId
      ? `Simpan perubahan data faskes "${nama}" (${state.editingId}) ke database?`
      : `Tambahkan faskes baru "${nama}" ke database?`;
    if (!window.confirm(confirmMsg)) {
      return;
    }

    let savedId = state.editingId;
    let storageInfo = "api";

    try {
      const url = state.editingId ? `/api/faskes/${encodeURIComponent(state.editingId)}` : "/api/faskes";
      const method = state.editingId ? "PUT" : "POST";
      const res = await apiFetch(url, {
        method,
        headers: getAuthHeaders(),
        body: JSON.stringify(faskesPayload),
      });
      if (res.status === 401) {
        handleLogout();
        showStatus("admin-login-status", "Sesi admin berakhir. Silakan login kembali.", true);
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan data faskes.");
      savedId = json.id_faskes || (json.facility && json.facility.id_faskes) || savedId;
      storageInfo = json.storage || "api";

      if (kapTahun && savedId) {
        const capRes = await apiFetch("/api/kapasitas", {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            id_faskes: savedId,
            nama_faskes: nama,
            tahun: kapTahun,
            tempat_tidur_total: kapTT,
            bor_persen: kapBOR,
            jumlah_spesialis: kapSpes,
            ringkasan_kapasitas: el("adm-layanan").value.trim(),
            sumber_data: kapSumber,
            catatan: "Input melalui Dashboard Admin",
          }),
        });
        const capJson = await capRes.json();
        if (!capRes.ok) throw new Error(capJson.error || "Gagal menyimpan data kapasitas.");
      }

      if (state.onDataSynced) await state.onDataSynced();
      const okMsg = `Data "${nama}" (${savedId}) berhasil disimpan ke database (${storageInfo}).`;
      showStatus("admin-form-status", okMsg, false);
      window.alert(okMsg);
    } catch (err) {
      // Fallback penyimpanan lokal browser jika server API offline
      if (!savedId) savedId = `LOCAL_${Date.now()}`;
      const normFac = window.WebGISDataLoader.normalizeFacility({
        ...faskesPayload,
        id_faskes: savedId,
        tempat_tidur_total: kapTT || "0",
        tempat_tidur_reguler: "0",
      });
      const idx = state.appData.facilities.findIndex((x) => x.id_faskes === savedId);
      if (idx >= 0) state.appData.facilities[idx] = normFac;
      else state.appData.facilities.push(normFac);

      let capObj = null;
      if (kapTahun) {
        capObj = {
          id_faskes: savedId,
          nama_faskes: nama,
          tahun: kapTahun,
          tempat_tidur_total: kapTT,
          bor_persen: kapBOR,
          jumlah_spesialis: kapSpes,
          ringkasan_kapasitas: el("adm-layanan").value.trim(),
          sumber_data: kapSumber,
          catatan: "Simpan lokal (offline fallback)",
        };
        state.appData.capacityHistory = state.appData.capacityHistory.filter(
          (c) => !(c.id_faskes === savedId && String(c.tahun) === String(kapTahun))
        );
        state.appData.capacityHistory.unshift(capObj);
      }
      saveOfflineFallback(normFac, capObj);
      if (state.onDataSynced) await state.onDataSynced(true);
      showStatus("admin-form-status", `API tidak terjangkau (${err.message}). Data disimpan di memori/browser lokal & langsung disinkronkan.`, false);
    }
  }

  function downloadCsvTemplate() {
    const header = "id_faskes,nama_faskes,tahun,tempat_tidur_total,bor_persen,jumlah_spesialis,ringkasan_kapasitas,sumber_data,catatan";
    const sample1 = 'RS001,"RSUD KH. Ahmad Hanafiah (Sukadana)",2025,98,,,Layanan Spesialis Dasar & PONEK,Profil Dinkes / SIRS 2025,Kosongkan BOR/spesialis jika belum terdata';
    const sample2 = 'RS006,"RSUD Jenderal Ahmad Yani Metro",2025,313,68.5,28,RS Rujukan Regional Kelas B,Laporan RSUD Metro 2025,Update tahun baru';
    const csv = `${header}\n${sample1}\n${sample2}\n`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "template_time_series_kapasitas_faskes.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleCsvFileChange(e) {
    hideStatus("admin-csv-status");
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const rawRows = window.WebGISDataLoader.parseCSV(String(reader.result || ""));
      const facById = new Map((state.appData.facilities || []).map((f) => [f.id_faskes.toLowerCase(), f]));
      const facByName = new Map((state.appData.facilities || []).map((f) => [f.nama_faskes.trim().toLowerCase(), f]));
      const existingCapKeys = new Set(
        (state.appData.capacityHistory || []).map((c) => `${c.id_faskes}::${c.tahun}`)
      );

      const validated = rawRows.map((r, idx) => {
        const rid = (r.id_faskes || "").trim().toLowerCase();
        const rname = (r.nama_faskes || "").trim().toLowerCase();
        const matched = (rid && facById.get(rid)) || (rname && facByName.get(rname)) || null;
        const tahun = (r.tahun || "").trim();
        const sumber = (r.sumber_data || "").trim();

        const errors = [];
        if (!matched) errors.push("Faskes tidak dikenali");
        if (!tahun || !/^\d{4}$/.test(tahun)) errors.push("Tahun tidak valid");
        if (!sumber) errors.push("Sumber data kosong");

        const mode = matched && tahun
          ? existingCapKeys.has(`${matched.id_faskes}::${tahun}`)
            ? "UPSERT (Update)"
            : "INSERT (Tahun Baru)"
          : "INVALID";

        return {
          rowNum: idx + 1,
          valid: errors.length === 0,
          errors,
          mode,
          matched,
          record: {
            id_faskes: matched ? matched.id_faskes : (r.id_faskes || ""),
            nama_faskes: matched ? matched.nama_faskes : (r.nama_faskes || ""),
            tahun,
            tempat_tidur_total: (r.tempat_tidur_total || "").trim(),
            bor_persen: (r.bor_persen || "").trim(),
            jumlah_spesialis: (r.jumlah_spesialis || "").trim(),
            ringkasan_kapasitas: (r.ringkasan_kapasitas || "").trim(),
            sumber_data: sumber,
            catatan: (r.catatan || "").trim(),
          },
        };
      });

      state.parsedCsvRows = validated;
      renderCsvPreview(validated);
    };
    reader.readAsText(file, "utf-8");
  }

  function renderCsvPreview(validated) {
    const wrap = el("admin-csv-preview-wrap");
    const tbody = el("admin-csv-preview-tbody");
    const btnApply = el("btn-apply-csv");
    if (!wrap || !tbody || !btnApply) return;

    wrap.classList.remove("hidden");
    const validCount = validated.filter((v) => v.valid).length;
    btnApply.disabled = validCount === 0;

    tbody.innerHTML = validated
      .map((v) => {
        const r = v.record;
        const badge = v.valid
          ? `<span class="pill-status ${v.mode.startsWith("INSERT") ? "pill-ok" : "pill-warn"}">${v.mode}</span>`
          : `<span class="pill-status pill-err">${v.errors.join("; ")}</span>`;
        return `
          <tr>
            <td>${v.rowNum}</td>
            <td>${v.matched ? `${v.matched.nama_faskes} (${v.matched.id_faskes})` : (r.nama_faskes || r.id_faskes || "-")}</td>
            <td>${r.tahun || "-"}</td>
            <td>${r.tempat_tidur_total || "<em>Belum terdata</em>"}</td>
            <td>${r.bor_persen || "<em>Belum terdata</em>"}</td>
            <td>${r.jumlah_spesialis || "<em>Belum terdata</em>"}</td>
            <td>${r.sumber_data || "<em>Kosong</em>"}</td>
            <td>${badge}</td>
          </tr>
        `;
      })
      .join("");
  }

  async function applyCsvBatch() {
    const validRecords = state.parsedCsvRows.filter((v) => v.valid).map((v) => v.record);
    if (validRecords.length === 0) return;

    if (!window.confirm(`Terapkan ${validRecords.length} baris update kapasitas dari CSV ke database?`)) {
      return;
    }

    try {
      const res = await apiFetch("/api/kapasitas/batch", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ records: validRecords }),
      });
      if (res.status === 401) {
        handleLogout();
        showStatus("admin-login-status", "Sesi admin berakhir. Silakan login kembali.", true);
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menerapkan batch CSV.");

      if (state.onDataSynced) await state.onDataSynced();
      showStatus(
        "admin-csv-status",
        `Batch CSV berhasil diterapkan (${json.storage}): ${json.inserted} baris baru (INSERT), ${json.updated} baris diperbarui (UPSERT).`,
        false
      );
      el("btn-apply-csv").disabled = true;
    } catch (err) {
      // Fallback lokal jika API offline
      for (const rec of validRecords) {
        state.appData.capacityHistory = state.appData.capacityHistory.filter(
          (c) => !(c.id_faskes === rec.id_faskes && String(c.tahun) === String(rec.tahun))
        );
        state.appData.capacityHistory.unshift(rec);
        saveOfflineFallback(null, rec);
      }
      if (state.onDataSynced) await state.onDataSynced(true);
      showStatus(
        "admin-csv-status",
        `API offline (${err.message}). ${validRecords.length} baris CSV diterapkan ke memori/browser lokal & langsung disinkronkan.`,
        false
      );
      el("btn-apply-csv").disabled = true;
    }
  }

  function init(appData, onDataSynced) {
    state.appData = appData;
    state.onDataSynced = onDataSynced;
    populateKecFilter();
    renderSummaryCards();
    renderFacilityTable();

    el("admin-search-faskes").addEventListener("input", () => {
      state.currentPage = 1;
      renderFacilityTable();
    });
    el("admin-filter-kec").addEventListener("change", () => {
      state.currentPage = 1;
      renderFacilityTable();
    });
    el("admin-filter-kelas").addEventListener("change", () => {
      state.currentPage = 1;
      renderFacilityTable();
    });
    const prevBtn = el("btn-admin-prev");
    const nextBtn = el("btn-admin-next");
    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        if (state.currentPage > 1) {
          state.currentPage--;
          renderFacilityTable();
        }
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        state.currentPage++;
        renderFacilityTable();
      });
    }
    el("adm-lat").addEventListener("input", syncPickerFromInputs);
    el("adm-lon").addEventListener("input", syncPickerFromInputs);
    el("btn-admin-add-new").addEventListener("click", () => {
      resetForm();
      toggleAdminEditorView(true);
    });
    const backBtn = el("btn-admin-back-list");
    if (backBtn) {
      backBtn.addEventListener("click", () => toggleAdminEditorView(false));
    }
    el("btn-admin-reset").addEventListener("click", () => {
      if (window.confirm("Reset semua isian pada form ini?")) {
        resetForm();
      }
    });
    el("admin-faskes-form").addEventListener("submit", handleFormSubmit);
    el("btn-download-csv-template").addEventListener("click", downloadCsvTemplate);
    el("admin-csv-file").addEventListener("change", handleCsvFileChange);
    el("btn-apply-csv").addEventListener("click", applyCsvBatch);
    el("admin-login-form").addEventListener("submit", handleLoginSubmit);
    el("btn-admin-logout").addEventListener("click", handleLogout);

    checkExistingSession();
  }

  function refresh(appData) {
    state.appData = appData;
    populateKecFilter();
    renderSummaryCards();
    renderFacilityTable();
  }

  function setPickerCoords(lat, lon, panMap) {
    const latInput = el("adm-lat");
    const lonInput = el("adm-lon");
    const pill = el("admin-picker-coords-pill");
    const rLat = Number(lat.toFixed(6));
    const rLon = Number(lon.toFixed(6));
    if (latInput) latInput.value = rLat;
    if (lonInput) lonInput.value = rLon;
    if (pill) pill.textContent = `${rLat}, ${rLon}`;

    if (state.pickerMap) {
      if (!state.pickerMarker) {
        state.pickerMarker = L.marker([rLat, rLon], { draggable: true }).addTo(state.pickerMap);
        state.pickerMarker.on("dragend", (ev) => {
          const pos = ev.target.getLatLng();
          setPickerCoords(pos.lat, pos.lng, false);
        });
      } else {
        state.pickerMarker.setLatLng([rLat, rLon]);
      }
      if (panMap) {
        state.pickerMap.setView([rLat, rLon], Math.max(state.pickerMap.getZoom(), 12));
      }
    }
  }

  function syncPickerFromInputs() {
    const lat = Number.parseFloat((el("adm-lat") || {}).value);
    const lon = Number.parseFloat((el("adm-lon") || {}).value);
    const pill = el("admin-picker-coords-pill");
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0 && lon !== 0) {
      if (pill) pill.textContent = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
      if (state.pickerMap) {
        if (!state.pickerMarker) {
          state.pickerMarker = L.marker([lat, lon], { draggable: true }).addTo(state.pickerMap);
          state.pickerMarker.on("dragend", (ev) => {
            const pos = ev.target.getLatLng();
            setPickerCoords(pos.lat, pos.lng, false);
          });
        } else {
          state.pickerMarker.setLatLng([lat, lon]);
        }
        state.pickerMap.setView([lat, lon], Math.max(state.pickerMap.getZoom(), 12));
      }
    } else {
      if (pill) pill.textContent = "Klik peta";
      if (state.pickerMap && state.pickerMarker) {
        state.pickerMap.removeLayer(state.pickerMarker);
        state.pickerMarker = null;
      }
    }
  }

  function ensurePickerMap() {
    const container = el("admin-picker-map");
    if (!container || typeof L === "undefined") return;
    if (!state.pickerMap) {
      state.pickerMap = L.map(container, { center: [-5.12, 105.55], zoom: 10 });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap",
      }).addTo(state.pickerMap);

      if (state.appData && state.appData.kecamatanGeoJSON) {
        L.geoJSON(state.appData.kecamatanGeoJSON, {
          style: { color: "#475569", weight: 1, fillColor: "#e2e8f0", fillOpacity: 0.25 },
          interactive: false,
        }).addTo(state.pickerMap);
      }

      state.pickerMap.on("click", (ev) => {
        setPickerCoords(ev.latlng.lat, ev.latlng.lng, false);
      });
    }

    setTimeout(() => {
      if (state.pickerMap) {
        state.pickerMap.invalidateSize();
        syncPickerFromInputs();
      }
    }, 100);
  }

function toggleAdminEditorView(showEditor) {
  const listView = document.getElementById("admin-list-view");
  const editorView = document.getElementById("admin-editor-view");
  if (!listView || !editorView) return;
  if (showEditor) {
    listView.classList.add("hidden");
    editorView.classList.remove("hidden");
    ensurePickerMap();
    editorView.scrollIntoView({ behavior: "smooth", block: "start" });
  } else {
    editorView.classList.add("hidden");
    listView.classList.remove("hidden");
  }
}

  return { init, refresh };
})();
