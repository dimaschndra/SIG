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

    <div class="beranda-grid">
      <article class="beranda-card">
        <h3>1. Maksud &amp; Tujuan Website</h3>
        <p>
          Menyediakan panduan spasial berbasis bukti untuk sistem rujukan berjenjang dari tingkat pertama (Puskesmas) menuju Rumah Sakit rujukan yang sesuai dengan tingkat kegawatan klinis, sehingga mempercepat pengambilan keputusan rujukan lintas kecamatan maupun lintas kabupaten/kota.
        </p>
      </article>

      <article class="beranda-card">
        <h3>2. Cakupan Wilayah &amp; Data Spasial</h3>
        <ul>
          <li><strong>24 Kecamatan</strong> definitif di Kabupaten Lampung Timur dengan batas administrasi poligon asli.</li>
          <li><strong>35+ Puskesmas (FKTP)</strong> dengan titik koordinat riil terverifikasi.</li>
          <li><strong>8+ Rumah Sakit Rujukan</strong>: RS Kelas C di Lampung Timur, RS Kelas B (Kota Metro), dan RS Kelas A (Kota Bandar Lampung).</li>
        </ul>
      </article>

      <article class="beranda-card">
        <h3>3. Fitur Utama Aplikasi</h3>
        <ul>
          <li><strong>Cari Rute &amp; Peta Rujukan:</strong> Memilih kecamatan, Puskesmas asal, dan kategori penyakit untuk mendapatkan rekomendasi RS terdekat beserta jalur tahap 1 &amp; tahap 2 di peta interaktif.</li>
          <li><strong>Riwayat Kapasitas Faskes (2021&ndash;2025):</strong> Menyajikan data historis Tempat Tidur (TT), BOR (%), dan jumlah dokter spesialis terverifikasi tanpa angka perkiraan/dummy.</li>
          <li><strong>Kelola Data (Admin):</strong> Pengelolaan data faskes, pemetaan koordinat langsung di peta, dan upload CSV terintegrasi PostgreSQL.</li>
        </ul>
      </article>

      <article class="beranda-card">
        <h3>4. Sumber Data &amp; Transparansi</h3>
        <p>
          Seluruh data bersumber dari <em>Profil Kesehatan Dinas Kesehatan Kabupaten Lampung Timur (2024&ndash;2025)</em>, <em>BPS Lampung Timur Dalam Angka</em>, data layanan <em>SIRS Online Kemenkes</em>, serta jaringan jalan riil <em>OpenStreetMap / OSRM</em>. Penyajian kapasitas bersifat historis/profil terverifikasi dan bukan ketersediaan bed <em>real-time</em>.
        </p>
      </article>
    </div>

    <footer class="beranda-footer">
      <div>
        <strong>SIAKES &mdash; Sistem Informasi Aksesibilitas Kesehatan</strong><br />
        Kabupaten Lampung Timur, Provinsi Lampung
      </div>
      <div>
        &copy; 2026 SIAKES WebGIS Rujukan Kesehatan &bull; Didukung Data Spasial PostgreSQL &amp; Leaflet.js
      </div>
    </footer>
  </div>
</section>
