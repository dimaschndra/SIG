<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Peta Rujukan Fasilitas Kesehatan Kabupaten Lampung Timur</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <link
    rel="stylesheet"
    href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
    integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="
    crossorigin=""
  />
  <link rel="stylesheet" href="css/style.css?v=419" />
</head>
<body>
  <div class="app-shell">
    <header class="top-header">
      <div class="header-left">
        <img src="assets/img/logo-siakes.png" alt="Logo SIAKES" class="header-logo" />
        <div class="header-brand-text">
          <h1 class="header-title">SIAKES &mdash; Peta Rujukan Kesehatan Lampung Timur</h1>
          <p class="header-subtitle">Sistem Informasi Aksesibilitas Kesehatan &amp; Rujukan Berjenjang</p>
        </div>
      </div>
      <nav class="header-tabs" aria-label="Navigasi Halaman WebGIS">
        <button type="button" class="nav-tab-btn active" data-tab="beranda">Beranda</button>
        <button type="button" class="nav-tab-btn" data-tab="map">Cari Rute &amp; Peta Rujukan</button>
        <button type="button" class="nav-tab-btn" data-tab="timeseries">Riwayat Kapasitas Faskes</button>
        <button type="button" class="nav-tab-btn" data-tab="admin">Kelola Data (Admin)</button>
      </nav>
    </header>

    <?php require __DIR__ . '/beranda.php'; ?>

    <main id="tab-map" class="main-workspace tab-panel hidden">
      <aside class="sidebar" aria-label="Panel Kontrol dan Informasi Rujukan">
        <section class="card" id="card-input">
          <div class="card-header">
            <h2 class="card-title">1. Input Kondisi &amp; Asal</h2>
          </div>
          <form id="referral-form" class="card-body">
            <div class="form-grid">
              <div class="form-group">
                <label for="select-kecamatan" class="form-label">Kecamatan Asal</label>
                <select id="select-kecamatan" class="form-select" required>
                  <option value="">Memuat 24 kecamatan...</option>
                </select>
              </div>
              <div class="form-group">
                <label for="select-faskes-asal" class="form-label">Faskes Pertama (FKTP / Puskesmas)</label>
                <select id="select-faskes-asal" class="form-select" required disabled>
                  <option value="">Pilih Kecamatan Asal terlebih dahulu</option>
                </select>
              </div>
              <div class="form-group">
                <label for="select-penyakit" class="form-label">Kategori Kondisi Penyakit</label>
                <select id="select-penyakit" class="form-select" required>
                  <option value="">Memuat kategori penyakit...</option>
                </select>
              </div>
            </div>

            <div class="form-actions">
              <button type="submit" id="btn-search" class="btn btn-primary">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="8"></circle>
                  <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
                Cari Faskes Rujukan
              </button>
              <button type="button" id="btn-reset" class="btn btn-secondary" title="Reset pilihan dan tampilan peta">
                Reset
              </button>
            </div>
            <p id="form-hint" class="form-hint" aria-live="polite"></p>
          </form>
        </section>

        <section class="card" id="card-recommendation">
          <div class="card-header">
            <h2 class="card-title">2. Rekomendasi Utama (Setelah Dipilih)</h2>
            <span id="rec-tier-pill" class="tier-pill hidden"></span>
          </div>
          <div class="card-body">
            <div id="rec-empty-state" class="info-empty-box">
              <p>Hasil rekomendasi akan muncul di sini.</p>
              <span>Pilih <strong>Kecamatan Asal</strong>, <strong>Faskes Pertama</strong>, dan <strong>Kategori Kondisi Penyakit</strong>, lalu klik <em>Cari Faskes Rujukan</em>.</span>
            </div>

            <div id="rec-active-state" class="rec-active hidden">
              <div class="rec-top-row">
                <div>
                  <h3 id="rec-facility-name" class="rec-facility-name">-</h3>
                  <p id="rec-facility-address" class="rec-facility-address">-</p>
                </div>
                <span id="rec-class-badge" class="badge-class">-</span>
              </div>

              <div class="rec-metrics">
                <div class="metric-item">
                  <span class="metric-label">Estimasi Jarak</span>
                  <strong id="rec-distance" class="metric-value">-</strong>
                </div>
                <div class="metric-item">
                  <span class="metric-label">Perkiraan Waktu Tempuh</span>
                  <strong id="rec-duration" class="metric-value">-</strong>
                </div>
                <div class="metric-item metric-wide">
                  <span class="metric-label">Jenis Rujukan &amp; Jalur</span>
                  <strong id="rec-referral-type" class="metric-value-sm">-</strong>
                </div>
              </div>

              <div id="rec-service-summary" class="rec-summary-box"></div>

              <div class="rec-reasons">
                <h4 class="reasons-title">Alasan Rekomendasi</h4>
                <ul id="rec-reasons-list" class="reasons-list"></ul>
              </div>
            </div>
          </div>
        </section>

        <section class="card" id="card-alternatives">
          <div class="card-header">
            <h2 class="card-title">3. Faskes Alternatif &amp; Ringkasan Asal</h2>
          </div>
          <div class="card-body">
            <div id="alt-empty-state" class="info-empty-box compact">
              <p>Opsi faskes alternatif terdekat dan ringkasan FKTP kecamatan asal akan ditampilkan setelah pencarian.</p>
            </div>

            <div id="alt-active-state" class="hidden">
              <div class="sub-section">
                <h3 class="sub-title">Faskes Alternatif Terdekat</h3>
                <div id="alt-list" class="alt-list"></div>
              </div>

              <div class="sub-section">
                <h3 class="sub-title">Ringkasan Puskesmas / FKTP Asal</h3>
                <div id="origin-summary" class="origin-summary"></div>
              </div>
            </div>

            <div id="non-spatial-notice" class="non-spatial-notice hidden"></div>
          </div>
        </section>
      </aside>

      <section class="map-pane" aria-label="Peta Interaktif Rujukan Kesehatan">
        <div id="map" class="leaflet-map"></div>

        <div class="map-legend" id="map-legend" aria-label="Legenda Peta">
          <div class="legend-header">
            <div class="legend-title">Legenda Faskes &amp; Rute</div>
            <button type="button" id="btn-toggle-legend" class="btn-legend-toggle" aria-expanded="true" aria-label="Sembunyikan legenda" title="Sembunyikan legenda">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="6 9 12 15 18 9"></polyline>
              </svg>
            </button>
          </div>
          <div class="legend-items" id="legend-items-body">
            <div class="legend-item">
              <span class="legend-icon legend-pkm">+</span>
              <span>Puskesmas / FKTP</span>
            </div>
            <div class="legend-item">
              <span class="legend-icon legend-rsc">H</span>
              <span>RS Kelas C (Lamtim)</span>
            </div>
            <div class="legend-item">
              <span class="legend-icon legend-rsab">&#9733;</span>
              <span>RS Rujukan Lanjutan (Kelas B/A)</span>
            </div>
            <div class="legend-item">
              <span class="legend-line legend-route-active"></span>
              <span>Rute Tahap 1 (FKTP &rarr; RS)</span>
            </div>
            <div class="legend-item">
              <span class="legend-line legend-route-tier2"></span>
              <span>Rute Tahap 2 (Rujukan Lanjutan)</span>
            </div>
            <div class="legend-item">
              <span class="legend-line legend-route-bg"></span>
              <span>Jaringan Rute Rujukan</span>
            </div>
          </div>
        </div>

        <footer class="map-disclaimer">
          *Penyajian di peta bersifat panduan aksesibilitas dan kesesuaian kelas, bukan pengganti keputusan klinis atau ketersediaan bed real-time.*
        </footer>
      </section>
    </main>

    <section id="tab-timeseries" class="tab-panel hidden page-container" aria-label="Time Series Kapasitas Rujukan">
      <div class="page-inner">
        <div class="page-banner">
          <div>
            <h2 class="page-heading">Time Series Kapasitas Fasilitas Kesehatan Rujukan</h2>
            <p class="page-sub">Data historis &amp; profil kapasitas terverifikasi per tahun/periode (bukan ketersediaan bed real-time). Sel kosong ditampilkan transparan sebagai <em>Belum terdata</em>.</p>
          </div>
          <div class="ts-filters">
            <input type="text" id="ts-search-input" class="form-input ts-search-input" placeholder="Cari faskes, tahun, atau sumber..." />
            <select id="ts-filter-kelas" class="form-select form-select-sm">
              <option value="">Semua Kelas / Tipe</option>
              <option value="FKTP">FKTP / Puskesmas</option>
              <option value="C">RS Kelas C</option>
              <option value="B">RS Kelas B</option>
              <option value="A">RS Kelas A</option>
            </select>
            <select id="ts-filter-faskes" class="form-select form-select-sm">
              <option value="">Semua Faskes</option>
            </select>
            <select id="ts-filter-tahun" class="form-select form-select-sm">
              <option value="">Semua Tahun</option>
            </select>
          </div>
        </div>

        <div class="kpi-grid-3" id="ts-kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">Total Catatan Periode Terdata</div>
            <div class="kpi-value" id="ts-kpi-records">-</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Total Tempat Tidur (Tahun Terpilih)</div>
            <div class="kpi-value" id="ts-kpi-tt">-</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Rentang Tahun Tersimpan</div>
            <div class="kpi-value" id="ts-kpi-years">-</div>
          </div>
        </div>

        <div class="ts-grid">
          <section class="card">
            <div class="card-header">
              <h3 class="card-title">Perbandingan Kapasitas Tempat Tidur (TT) Terdata</h3>
            </div>
            <div class="card-body">
              <div id="ts-chart-container" class="ts-chart-bars"></div>
            </div>
          </section>

          <section class="card">
            <div class="card-header">
              <h3 class="card-title">Tabel Riwayat Kapasitas Faskes (Terverifikasi)</h3>
              <span id="ts-table-limit-info" class="tier-pill">Maks. 10 baris</span>
            </div>
            <div class="card-body table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Tahun</th>
                    <th>Nama Faskes</th>
                    <th>Kelas</th>
                    <th>Tempat Tidur (TT)</th>
                    <th>BOR (%)</th>
                    <th>Jml Spesialis</th>
                    <th>Sumber Data</th>
                  </tr>
                </thead>
                <tbody id="ts-table-body"></tbody>
              </table>
              <div class="admin-pagination" id="ts-pagination">
                <button type="button" id="btn-ts-prev" class="btn btn-secondary btn-sm">Sebelumnya</button>
                <span id="ts-page-info" class="page-sub">Halaman 1 dari 1</span>
                <button type="button" id="btn-ts-next" class="btn btn-secondary btn-sm">Berikutnya</button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </section>

    <section id="tab-admin" class="tab-panel hidden page-container" aria-label="Dashboard Admin Faskes dan Kapasitas">
      <div class="page-inner">
        <div id="admin-login-gate" class="admin-login-wrap">
          <section class="card admin-login-card">
            <div class="login-hero">
              <div class="login-icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                </svg>
              </div>
              <h2 class="login-title">Masuk Pengelola Data</h2>
              <p class="login-subtitle">Silakan masuk untuk memperbarui data fasilitas kesehatan dan kapasitas rujukan.</p>
            </div>
            <div class="card-body login-body">
              <form id="admin-login-form" class="admin-login-form">
                <div class="form-group">
                  <label for="adm-login-user" class="form-label">Username</label>
                  <input type="text" id="adm-login-user" class="form-input" required autocomplete="username" placeholder="Masukkan username" />
                </div>
                <div class="form-group">
                  <label for="adm-login-pass" class="form-label">Password</label>
                  <input type="password" id="adm-login-pass" class="form-input" required autocomplete="current-password" placeholder="Masukkan password" />
                </div>
                <div class="form-actions">
                  <button type="submit" class="btn btn-primary btn-full">Masuk</button>
                </div>
                <div id="admin-login-status" class="admin-status hidden" role="status"></div>
              </form>
            </div>
          </section>
        </div>

        <div id="admin-workspace" class="hidden">
          <div class="admin-session-bar">
            <button type="button" id="btn-admin-logout" class="btn btn-secondary btn-sm">Logout Admin</button>
          </div>

          <div class="kpi-grid-3">
            <div class="kpi-card">
              <div class="kpi-label">Total Faskes Terdata</div>
              <div class="kpi-value" id="admin-kpi-total">-</div>
              <div class="kpi-sub" id="admin-kpi-total-sub">Memuat data...</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Kelengkapan Koordinat Riil</div>
              <div class="kpi-value" id="admin-kpi-coords">-</div>
              <div class="kpi-sub" id="admin-kpi-coords-sub">Memuat data...</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Periode Kapasitas Tersimpan</div>
              <div class="kpi-value" id="admin-kpi-periods">-</div>
              <div class="kpi-sub" id="admin-kpi-periods-sub">Profil kapasitas terverifikasi</div>
            </div>
          </div>

          <!-- Tampilan Utama Admin: Daftar Faskes & Upload CSV -->
          <div id="admin-list-view" class="admin-view-stack">
            <section class="card">
              <div class="card-header">
                <h2 class="card-title">Daftar Fasilitas Kesehatan</h2>
                <button type="button" id="btn-admin-add-new" class="btn btn-primary btn-sm">+ Tambah Faskes</button>
              </div>
              <div class="card-body">
                <div class="admin-filter-bar">
                  <input type="text" id="admin-search-faskes" class="form-input" placeholder="Cari nama faskes..." />
                  <select id="admin-filter-kec" class="form-select form-select-sm">
                    <option value="">Semua Kecamatan atau Wilayah</option>
                  </select>
                  <select id="admin-filter-kelas" class="form-select form-select-sm">
                    <option value="">Semua Kelas atau Tipe</option>
                    <option value="FKTP">FKTP / Puskesmas</option>
                    <option value="C">RS Kelas C</option>
                    <option value="B">RS Kelas B</option>
                    <option value="A">RS Kelas A</option>
                  </select>
                </div>
                <div class="table-wrap admin-table-scroll">
                  <table class="data-table">
                    <thead>
                      <tr>
                        <th>No</th>
                        <th>Nama Faskes</th>
                        <th>Kelas dan Wilayah</th>
                        <th>Koordinat</th>
                        <th>Status Data</th>
                        <th>Aksi</th>
                      </tr>
                    </thead>
                    <tbody id="admin-faskes-tbody"></tbody>
                  </table>
                </div>
                <div class="admin-pagination" id="admin-pagination">
                  <button type="button" id="btn-admin-prev" class="btn btn-secondary btn-sm">Sebelumnya</button>
                  <span id="admin-page-info" class="page-sub">Halaman 1 dari 1</span>
                  <button type="button" id="btn-admin-next" class="btn btn-secondary btn-sm">Berikutnya</button>
                </div>
              </div>
            </section>

            <section class="card admin-csv-card">
              <div class="card-header">
                <h2 class="card-title">Upload CSV Kapasitas Faskes</h2>
                <button type="button" id="btn-download-csv-template" class="btn btn-secondary btn-sm">Download Template CSV</button>
              </div>
              <div class="card-body">
                <div class="csv-upload-bar">
                  <input type="file" id="admin-csv-file" accept=".csv,text/csv" class="form-input" />
                  <button type="button" id="btn-apply-csv" class="btn btn-primary" disabled>Terapkan Update ke Database</button>
                </div>
                <p class="page-sub csv-help-text">
                  Kolom yang didukung: <code>id_faskes</code> atau <code>nama_faskes</code>, <code>tahun</code>, <code>tempat_tidur_total</code>, <code>bor_persen</code>, <code>jumlah_spesialis</code>, <code>ringkasan_kapasitas</code>, <code>sumber_data</code>, <code>catatan</code>. Nilai kosong dibiarkan kosong tanpa angka perkiraan.
                </p>
                <div id="admin-csv-status" class="admin-status hidden" role="status"></div>
                <div id="admin-csv-preview-wrap" class="table-wrap csv-preview-wrap hidden">
                  <table class="data-table">
                    <thead>
                      <tr>
                        <th>Baris</th>
                        <th>Faskes Cocok</th>
                        <th>Tahun</th>
                        <th>TT</th>
                        <th>BOR (%)</th>
                        <th>Spesialis</th>
                        <th>Sumber Data</th>
                        <th>Aksi atau Validasi</th>
                      </tr>
                    </thead>
                    <tbody id="admin-csv-preview-tbody"></tbody>
                  </table>
                </div>
              </div>
            </section>
          </div>

          <!-- Halaman / Tampilan Form Tambah & Edit Faskes -->
          <div id="admin-editor-view" class="hidden">
            <div class="admin-editor-split">
              <section class="card admin-picker-card">
                <div class="card-header">
                  <h2 class="card-title">Pilih Titik Koordinat di Peta</h2>
                  <span id="admin-picker-coords-pill" class="tier-pill">Klik peta</span>
                </div>
                <div class="card-body">
                  <div id="admin-picker-map" class="admin-picker-map" aria-label="Peta pilih koordinat faskes"></div>
                  <p class="page-sub" style="margin-top:8px;">Klik lokasi pada peta atau geser marker untuk mengisi <strong>Latitude</strong> &amp; <strong>Longitude</strong> secara otomatis.</p>
                </div>
              </section>
              <section class="card admin-editor-card">
              <div class="card-header editor-header">
                <div class="editor-header-left">
                  <button type="button" id="btn-admin-back-list" class="btn btn-secondary btn-sm">Kembali ke Daftar</button>
                  <h2 class="card-title" id="admin-form-title">Form Tambah Faskes</h2>
                </div>
                <span id="admin-form-mode-badge" class="tier-pill">Mode: Tambah Baru</span>
              </div>
              <div class="card-body">
                <form id="admin-faskes-form" class="admin-form">
                  <div class="form-section-title">Bagian A: Data Faskes</div>
                  <div class="admin-form-grid">
                    <div class="form-group">
                      <label for="adm-id-faskes" class="form-label">ID Faskes</label>
                      <input type="text" id="adm-id-faskes" class="form-input" placeholder="Otomatis saat tambah baru" readonly />
                    </div>
                    <div class="form-group">
                      <label for="adm-kode-sirs" class="form-label">Kode Resmi atau SIRS</label>
                      <input type="text" id="adm-kode-sirs" class="form-input" placeholder="Opsional (kosongkan jika belum ada)" />
                    </div>
                    <div class="form-group span-2">
                      <label for="adm-nama-faskes" class="form-label">Nama Faskes *</label>
                      <input type="text" id="adm-nama-faskes" class="form-input" required placeholder="Contoh: RSUD KH. Ahmad Hanafiah" />
                    </div>
                    <div class="form-group">
                      <label for="adm-kategori" class="form-label">Kategori Faskes</label>
                      <select id="adm-kategori" class="form-select">
                        <option value="Puskesmas Non-Rawat Inap">Puskesmas Non-Rawat Inap (FKTP)</option>
                        <option value="Puskesmas Rawat Inap">Puskesmas Rawat Inap (FKTP)</option>
                        <option value="RS Kelas C">RS Umum Kelas C</option>
                        <option value="RSIA Kelas C">RS Khusus Ibu dan Anak (RSIA)</option>
                        <option value="RS Kelas B (Lintas Batas)">RS Umum Kelas B</option>
                        <option value="RS Kelas A (Lintas Batas)">RS Umum Kelas A</option>
                      </select>
                    </div>
                    <div class="form-group">
                      <label for="adm-kelas" class="form-label">Kelas atau Tipe</label>
                      <select id="adm-kelas" class="form-select">
                        <option value="FKTP">FKTP</option>
                        <option value="C">Kelas C</option>
                        <option value="B">Kelas B</option>
                        <option value="A">Kelas A</option>
                      </select>
                    </div>
                    <div class="form-group">
                      <label for="adm-kecamatan" class="form-label">Kecamatan *</label>
                      <select id="adm-kecamatan" class="form-select" required>
                        <option value="">Pilih Kecamatan</option>
                      </select>
                    </div>
                    <div class="form-group">
                      <label for="adm-kabkota" class="form-label">Kabupaten atau Kota</label>
                      <select id="adm-kabkota" class="form-select">
                        <option value="Kab. Lampung Timur">Kabupaten Lampung Timur</option>
                        <option value="Kota Metro">Kota Metro</option>
                        <option value="Kota Bandar Lampung">Kota Bandar Lampung</option>
                      </select>
                    </div>
                    <div class="form-group span-2">
                      <label for="adm-alamat" class="form-label">Alamat</label>
                      <input type="text" id="adm-alamat" class="form-input" placeholder="Alamat lengkap fasilitas kesehatan" />
                    </div>
                    <div class="form-group">
                      <label for="adm-lat" class="form-label">Latitude (Desimal Riil)</label>
                      <input type="number" step="any" id="adm-lat" class="form-input" placeholder="Kosongkan jika belum terdata" />
                    </div>
                    <div class="form-group">
                      <label for="adm-lon" class="form-label">Longitude (Desimal Riil)</label>
                      <input type="number" step="any" id="adm-lon" class="form-input" placeholder="Kosongkan jika belum terdata" />
                    </div>
                    <div class="form-group span-2">
                      <label for="adm-layanan" class="form-label">Layanan Unggulan dan Sumber Verifikasi</label>
                      <input type="text" id="adm-layanan" class="form-input" placeholder="Contoh: IGD 24 Jam, Poli Anak, SIRS Kemenkes 2024" />
                    </div>
                  </div>

                  <div class="form-section-title section-divider">Bagian B: Kapasitas per Tahun atau Periode (Opsional)</div>
                  <div class="admin-form-grid">
                    <div class="form-group">
                      <label for="adm-kap-tahun" class="form-label">Tahun atau Periode</label>
                      <input type="number" id="adm-kap-tahun" class="form-input" min="2015" max="2035" placeholder="Contoh: 2025" />
                    </div>
                    <div class="form-group">
                      <label for="adm-kap-tt" class="form-label">Tempat Tidur (TT)</label>
                      <input type="number" id="adm-kap-tt" class="form-input" min="0" placeholder="Kosongkan jika belum terdata" />
                    </div>
                    <div class="form-group">
                      <label for="adm-kap-bor" class="form-label">BOR (%)</label>
                      <input type="number" step="0.01" id="adm-kap-bor" class="form-input" min="0" max="100" placeholder="Kosongkan jika belum terdata" />
                    </div>
                    <div class="form-group">
                      <label for="adm-kap-spesialis" class="form-label">Jumlah Spesialis Terdata</label>
                      <input type="number" id="adm-kap-spesialis" class="form-input" min="0" placeholder="Kosongkan jika belum terdata" />
                    </div>
                    <div class="form-group span-2">
                      <label for="adm-kap-sumber" class="form-label">Sumber Verifikasi Kapasitas</label>
                      <input type="text" id="adm-kap-sumber" class="form-input" placeholder="Contoh: Profil Kesehatan Dinkes 2025 atau SIRS Online" />
                    </div>
                  </div>

                  <div class="form-actions">
                    <button type="submit" class="btn btn-primary">Simpan ke Database</button>
                    <button type="button" id="btn-admin-reset" class="btn btn-secondary">Reset Form</button>
                  </div>
                  <div id="admin-form-status" class="admin-status hidden" role="status"></div>
                </form>
              </div>
            </section>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>

  <script
    src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
    integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo="
    crossorigin=""
  ></script>

  <script src="js/dataLoader.js?v=420"></script>
  <script src="js/referralEngine.js?v=403"></script>
  <script src="js/mapManager.js?v=406"></script>
  <script src="js/timeSeries.js?v=412"></script>
  <script src="js/adminDashboard.js?v=420"></script>
  <script src="js/app.js?v=415"></script>
</body>
</html>