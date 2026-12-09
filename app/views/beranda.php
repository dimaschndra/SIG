<!-- Modul Beranda (Landing Page SIAKES) -->
<section id="tab-beranda" class="tab-panel active page-container" aria-label="Beranda SIAKES">
  <div class="page-inner">
    <div class="beranda-hero">
      <span class="beranda-badge">SIAKES &bull; Sistem Informasi Aksesibilitas Kesehatan</span>
      <h2 class="beranda-title">Sistem Informasi Geografis Rujukan Kesehatan Berjenjang &amp; Lintas Batas Kabupaten Lampung Timur</h2>
      <p class="beranda-desc">
        <strong>SIAKES</strong> membantu masyarakat, tenaga kesehatan Puskesmas (FKTP), dan pengelola layanan kesehatan dalam memetakan aksesibilitas fasilitas kesehatan, menentukan rute rujukan terpendek berbasis jaringan jalan riil, serta memantau riwayat kapasitas rumah sakit secara transparan dan terverifikasi.
      </p>
      <div class="beranda-actions">
        <button type="button" class="btn-hero-primary" data-go-tab="map">Cari Rute &amp; Peta Rujukan</button>
        <button type="button" class="btn-hero-secondary" data-go-tab="timeseries">Lihat Riwayat Kapasitas (2021&ndash;2025)</button>
      </div>
    </div>

    <section class="beranda-mission-section">
  <div class="beranda-mission-grid">
    <div class="beranda-mission-content">
      <span class="beranda-mission-kicker">MAKSUD &amp; TUJUAN WEBSITE</span>
      <h2 class="beranda-mission-heading">
        Sistem Rujukan Berjenjang Kabupaten Lampung Timur
      </h2>

      <div class="beranda-mission-panel active" data-mission-panel="tujuan">
        <h3 class="beranda-mission-subtitle">Maksud &amp; Tujuan SIAKES</h3>
        <p class="beranda-mission-text">
          Menyediakan panduan spasial berbasis bukti untuk sistem rujukan berjenjang dari tingkat pertama (Puskesmas) menuju Rumah Sakit rujukan yang sesuai dengan tingkat kegawatan klinis, sehingga mempercepat pengambilan keputusan rujukan lintas kecamatan maupun lintas kabupaten/kota.
        </p>
        <p class="beranda-mission-text">
          Seluruh alur dirancang agar masyarakat, tenaga kesehatan FKTP, dan pengelola layanan dapat membaca aksesibilitas wilayah secara jelas, terukur, dan terstruktur.
        </p>
      </div>

      <div class="beranda-mission-panel" data-mission-panel="rujukan">
        <h3 class="beranda-mission-subtitle">Alur Rujukan Berjenjang &amp; Lintas Batas</h3>
        <p class="beranda-mission-text">
          Membantu pemetaan rujukan bertahap mulai dari FKTP/Puskesmas ke fasilitas rujukan lanjutan sesuai kelas layanan dan kebutuhan klinis pasien di Kabupaten Lampung Timur maupun wilayah sekitar.
        </p>
        <p class="beranda-mission-text">
          Memudahkan perbandingan jarak, waktu tempuh jaringan jalan, dan kesiapan fasilitas rujukan tanpa mengabaikan ketepatan jenjang pelayanan.
        </p>
      </div>

      <div class="beranda-mission-panel" data-mission-panel="keputusan">
        <h3 class="beranda-mission-subtitle">Percepatan Pengambilan Keputusan</h3>
        <p class="beranda-mission-text">
          Menyajikan informasi spasial dan historis kapasitas fasilitas kesehatan secara ringkas agar petugas dan pengambil kebijakan dapat menentukan opsi rujukan lebih cepat dan tepat sasaran.
        </p>
        <p class="beranda-mission-text">
          Mendukung transparansi data rujukan lintas kecamatan maupun lintas kabupaten/kota berbasis data resmi yang terverifikasi.
        </p>
      </div>
    </div>

    <div class="beranda-mission-media">
      <img
        src="assets/img/maksud-tujuan-medis.jpg"
        alt="Tenaga medis mencatat data rujukan pasien di SIAKES"
        class="beranda-mission-img"
      />
    </div>
  </div>
</section>

<section class="beranda-three-section">
  <div class="beranda-three-header">
    <span class="beranda-three-kicker">INFORMASI &amp; LAYANAN SIAKES</span>
    <h2 class="beranda-three-title">Ringkasan Data, Fitur &amp; Sumber Rujukan</h2>
    <p class="beranda-three-subtitle">
      Informasi ringkas mengenai cakupan wilayah, fitur utama peta rujukan, serta transparansi sumber data SIAKES.
    </p>
  </div>

  <div class="beranda-grid beranda-grid-three">
    <article class="beranda-card">
      <span class="beranda-card-tag">01 &bull; Wilayah</span>
      <h3>Cakupan Wilayah &amp; Data Spasial</h3>
      <ul>
        <li><strong>24 Kecamatan</strong> definitif Lampung Timur dengan poligon batas administrasi asli.</li>
        <li><strong>35+ Puskesmas (FKTP)</strong> dengan koordinat riil terverifikasi.</li>
        <li><strong>8+ RS Rujukan:</strong> RS Kelas C (Lamtim), Kelas B (Metro), dan Kelas A (Bandar Lampung).</li>
      </ul>
    </article>

    <article class="beranda-card">
      <span class="beranda-card-tag">02 &bull; Modul</span>
      <h3>Fitur Utama Aplikasi</h3>
      <ul>
        <li><strong>Cari Rute &amp; Peta Rujukan:</strong> Rekomendasi RS terdekat dan jalur tahap 1 &amp; 2 di peta interaktif.</li>
        <li><strong>Riwayat Kapasitas (2021&ndash;2025):</strong> Data historis TT, BOR (%), dan dokter spesialis terverifikasi.</li>
        <li><strong>Kelola Data (Admin):</strong> Kelola faskes, pilih titik di peta, dan upload CSV ke PostgreSQL.</li>
      </ul>
    </article>

    <article class="beranda-card">
      <span class="beranda-card-tag">03 &bull; Transparansi</span>
      <h3>Sumber Data &amp; Transparansi</h3>
      <p>
        Bersumber dari Profil Kesehatan Dinkes Lampung Timur (2024&ndash;2025), BPS Lampung Timur Dalam Angka, SIRS Online Kemenkes, serta jaringan jalan OpenStreetMap/OSRM. Kapasitas bersifat historis/terverifikasi, bukan ketersediaan bed <em>real-time</em>.
      </p>
    </article>
  </div>
</section>

    <footer class="beranda-footer">
      <div>
        <strong>SIAKES - Sistem Informasi Aksesibilitas Kesehatan</strong><br />
        Kabupaten Lampung Timur, Provinsi Lampung
      </div>
      <div>
        &copy; 2026 SIAKES WebGIS Rujukan Kesehatan
      </div>
    </footer>
  </div>
</section>
