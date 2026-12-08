/**
 * mapManager.js
 * Mengelola peta interaktif Leaflet: basemap, poligon batas wilayah & 24 kecamatan,
 * marker faskes (hanya titik dengan koordinat valid), jaringan rute, dan sorotan rute aktif.
 */
window.WebGISMapManager = (function () {
  "use strict";

  const PASTEL_PALETTE = [
    "#dbeafe",
    "#dcfce7",
    "#fef3c7",
    "#fce7f3",
    "#e0e7ff",
    "#ccfbf1",
    "#fde68a",
    "#f3e8ff",
    "#d1fae5",
    "#ffedd5",
  ];

  let map = null;
  let kecLayer = null;
  let kecLabelsLayer = null;
  let wilayahLayer = null;
  let routeSegmentLayers = [];
  let routesBgLayer = null;
  let activeRouteLayer = null;
  let markersLayer = null;
  let markerById = new Map();
  let defaultBounds = null;

  function hashString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = (h * 31 + str.charCodeAt(i)) >>> 0;
    }
    return h;
  }

  function createFacilityIcon(facility, isHighlighted) {
    const cls = (facility.kelas_faskes || "").toUpperCase();
    const extra = isHighlighted ? " marker-highlighted" : "";

    if (facility.jenis_faskes === "Puskesmas") {
      return L.divIcon({
        className: "",
        html: `<div class="marker-pin marker-pkm${extra}" title="${facility.nama_faskes}">+</div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
        popupAnchor: [0, -12],
      });
    }
    if (cls === "C") {
      return L.divIcon({
        className: "",
        html: `<div class="marker-pin marker-rsc${extra}" title="${facility.nama_faskes}">H</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
        popupAnchor: [0, -14],
      });
    }
    if (cls === "B") {
      return L.divIcon({
        className: "",
        html: `<div class="marker-pin marker-rsb${extra}" title="${facility.nama_faskes}">&#9733;</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -15],
      });
    }
    return L.divIcon({
      className: "",
      html: `<div class="marker-pin marker-rsa${extra}" title="${facility.nama_faskes}">&#9733;</div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -16],
    });
  }

  function buildFacilityPopup(f) {
    const cls = (f.kelas_faskes || "").toUpperCase();
    const kelasLabel = cls === "FKTP" ? "FKTP" : `Kelas ${cls}`;
    const badgeCls =
      cls === "A" ? "kelas-a" : cls === "B" ? "kelas-b" : cls === "C" ? "kelas-c" : "kelas-fktp";

    const bedRow =
      f.tempat_tidur_total > 0
        ? `<div class="popup-row">
             <span class="popup-label">Kapasitas</span>
             <span class="popup-val">${f.tempat_tidur_total} tempat tidur (${f.tempat_tidur_reguler} reguler)</span>
           </div>`
        : "";

    return `
      <div class="faskes-popup">
        <div class="popup-header">
          <div class="popup-title">${f.nama_faskes}</div>
          <span class="badge-class ${badgeCls}">${kelasLabel}</span>
        </div>
        <div class="popup-sub">${f.kab_kota || "-"} &mdash; Kec. ${f.kecamatan || "-"}</div>
        <div class="popup-body">
          <div class="popup-row">
            <span class="popup-label">Layanan</span>
            <span class="popup-val">${f.layanan_unggulan || f.tingkat_pelayanan || "-"}</span>
          </div>
          ${bedRow}
          <div class="popup-row">
            <span class="popup-label">Alamat</span>
            <span class="popup-val">${f.alamat || "-"}</span>
          </div>
        </div>
      </div>
    `;
  }

  function initMap(data) {
    map = L.map("map", {
      center: [-5.22, 105.55],
      zoom: 10,
      zoomControl: false,
    });

    L.control.zoom({ position: "topright" }).addTo(map);

    const osmStandard = L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }
    );

    osmStandard.addTo(map);

    // 1. Batas Administrasi Wilayah Sekitar (Kota Metro & Kota Bandar Lampung)
    wilayahLayer = L.geoJSON(data.wilayahGeoJSON, {
      style: (feat) => {
        const kab = (feat.properties && feat.properties.nama_wilayah) || "";
        const isMain = kab.includes("Lampung Timur");
        return {
          color: isMain ? "#475569" : "#94a3b8",
          weight: isMain ? 1.8 : 1.3,
          dashArray: isMain ? null : "4 4",
          fillColor: isMain ? "transparent" : "#e2e8f0",
          fillOpacity: isMain ? 0 : 0.28,
        };
      },
      onEachFeature: (feat, layer) => {
        const p = feat.properties || {};
        layer.bindTooltip(p.nama_wilayah || "", {
          direction: "center",
          className: "kec-label",
          sticky: true,
        });
      },
    }).addTo(map);

    // 2. Poligon 24 Kecamatan Lampung Timur + Wilayah Lintas Batas
    kecLabelsLayer = L.layerGroup();

    kecLayer = L.geoJSON(data.kecamatanGeoJSON, {
      style: (feat) => {
        const p = feat.properties || {};
        const isLamtim = p.kab_kota === "Kabupaten Lampung Timur";
        const colorIdx = hashString(p.nama_kec || "") % PASTEL_PALETTE.length;
        return {
          color: isLamtim ? "#64748b" : "#94a3b8",
          weight: isLamtim ? 1.1 : 1,
          fillColor: isLamtim ? PASTEL_PALETTE[colorIdx] : "#f1f5f9",
          fillOpacity: isLamtim ? 0.52 : 0.32,
        };
      },
      onEachFeature: (feat, layer) => {
        const p = feat.properties || {};
        const name = p.nama_kec || "";

        // Tooltip hover agar selalu bersih saat kursor diarahkan
        layer.bindTooltip(name, {
          direction: "center",
          className: "kec-label",
          sticky: true,
        });

        // Label permanen hanya ditampilkan pada zoom >= 11 agar tidak bertumpuk
        const lat = Number.isFinite(p.centroid_lat)
          ? p.centroid_lat
          : layer.getBounds().getCenter().lat;
        const lon = Number.isFinite(p.centroid_lon)
          ? p.centroid_lon
          : layer.getBounds().getCenter().lng;

        L.marker([lat, lon], {
          interactive: false,
          icon: L.divIcon({
            className: "kec-label-marker",
            html: `<span>${name}</span>`,
            iconSize: [110, 18],
            iconAnchor: [55, 9],
          }),
        }).addTo(kecLabelsLayer);

        layer.bindPopup(`
          <div>
            <div class="popup-title">${name}</div>
            <div class="popup-meta">${p.kab_kota || ""} | Zona ${p.zona_wilayah || "-"}</div>
            <div style="font-size:11.5px; color:#334155;">
              <div><strong>Luas:</strong> ${p.luas_km2 || "-"} km&sup2;</div>
              <div><strong>Penduduk (2024):</strong> ${
                p.penduduk_2024 ? Number(p.penduduk_2024).toLocaleString("id-ID") : "-"
              } jiwa</div>
            </div>
          </div>
        `);

        layer.on("popupopen", () => {
          layer.setStyle({
            color: "#0f172a",
            weight: 2.2,
            fillOpacity: 0.65,
          });
          if (!L.Browser.ie && !L.Browser.opera && !L.Browser.edge) {
            layer.bringToFront();
          }
        });

        layer.on("popupclose", () => {
          kecLayer.resetStyle(layer);
        });
      },
    }).addTo(map);

    function syncKecLabelsVisibility() {
      if (map.getZoom() >= 11) {
        if (!map.hasLayer(kecLabelsLayer)) map.addLayer(kecLabelsLayer);
      } else {
        if (map.hasLayer(kecLabelsLayer)) map.removeLayer(kecLabelsLayer);
      }
    }
    map.on("zoomend", syncKecLabelsVisibility);

    // 3. Jaringan Rute Rujukan (latar belakang tipis)
    routesBgLayer = L.geoJSON(data.routesGeoJSON, {
      style: () => ({
        color: "#94a3b8",
        weight: 1.6,
        opacity: 0.45,
        dashArray: "4 4",
      }),
      onEachFeature: (feat, layer) => {
        const p = feat.properties || {};
        layer.bindPopup(`
          <div>
            <div class="popup-title">${p.nama_rute || "Rute Rujukan"}</div>
            <div class="popup-meta">${p.kategori_rujukan || ""}</div>
            <div style="font-size:11.5px; color:#334155;">
              <div><strong>Jarak:</strong> ${p.jarak_jalan_km} km</div>
              <div><strong>Estimasi Waktu:</strong> ${p.estimasi_menit} menit</div>
              <div><strong>Status:</strong> ${p.status_rute}</div>
            </div>
          </div>
        `);
      },
    }).addTo(map);

    // 4. Layer Rute Aktif (kosong di awal)
    activeRouteLayer = L.layerGroup().addTo(map);

    // 5. Layer Titik Faskes (hanya yang memiliki koordinat valid)
    markersLayer = L.layerGroup().addTo(map);
    renderFacilityMarkers(data.facilities, new Set());

    // fitBounds otomatis ke layer batas wilayah (Lampung Timur, Metro, & Bandar Lampung)
    if (wilayahLayer.getBounds().isValid()) {
      defaultBounds = wilayahLayer.getBounds().pad(0.03);
      map.fitBounds(defaultBounds);
    } else if (kecLayer.getBounds().isValid()) {
      defaultBounds = kecLayer.getBounds().pad(0.03);
      map.fitBounds(defaultBounds);
    }
    syncKecLabelsVisibility();
  }

  function renderFacilityMarkers(facilities, highlightedIds) {
    markersLayer.clearLayers();
    markerById.clear();

    for (const f of facilities) {
      if (!f.hasValidCoords) continue;
      const isHighlighted = highlightedIds.has(f.id_faskes);
      const marker = L.marker([f.lat, f.lon], {
        icon: createFacilityIcon(f, isHighlighted),
        zIndexOffset: isHighlighted ? 600 : f.jenis_faskes === "Puskesmas" ? 100 : 300,
      });

      marker.bindPopup(buildFacilityPopup(f), { maxWidth: 290 });
      marker.addTo(markersLayer);
      markerById.set(f.id_faskes, marker);
    }
  }

  function highlightRecommendation(result, allFacilities) {
    activeRouteLayer.clearLayers();
    routeSegmentLayers = [];
    if (!result || !result.primary) return;

    const primary = result.primary;
    const highlightSet = new Set([
      primary.originFacility.id_faskes,
      primary.facility.id_faskes,
      ...primary.hops,
    ]);

    renderFacilityMarkers(allFacilities, highlightSet);

    const bounds = L.latLngBounds([]);

    if (primary.originFacility.hasValidCoords) {
      bounds.extend([primary.originFacility.lat, primary.originFacility.lon]);
    }
    if (primary.facility.hasValidCoords) {
      bounds.extend([primary.facility.lat, primary.facility.lon]);
    }

    // Gambar setiap segmen rute aktif dengan warna kontras per tahap
    if (primary.segments && primary.segments.length > 0) {
      primary.segments.forEach((seg, idx) => {
        if (!seg.coordinates || seg.coordinates.length === 0) return;
        const latLngs = seg.coordinates.map(([lon, lat]) => [lat, lon]);

        // Garis luar putih (non-interaktif agar tidak menghalangi klik jalur)
        L.polyline(latLngs, {
          color: "#ffffff",
          weight: 9,
          opacity: 0.92,
          interactive: false,
        }).addTo(activeRouteLayer);

        // Tahap 1: Oranye terang (#f59e0b), Tahap 2+: Ungu tegas (#9333ea)
        const routeColor = idx === 0 ? "#f59e0b" : "#9333ea";
        const routeLine = L.polyline(latLngs, {
          color: routeColor,
          weight: 5.5,
          opacity: 0.98,
        }).addTo(activeRouteLayer);

        routeLine.bindPopup(`
          <div>
            <div class="popup-title">Tahap ${idx + 1}: ${seg.nama_rute}</div>
            <div style="font-size:11.5px; color:#334155;">
              <div><strong>Jarak Segmen:</strong> ${seg.jarak_km} km</div>
              <div><strong>Estimasi Waktu:</strong> ${seg.menit} menit</div>
              <div><strong>Sumber:</strong> ${seg.status_rute}</div>
            </div>
          </div>
        `);

        routeSegmentLayers.push(routeLine);
        bounds.extend(routeLine.getBounds());
      });
    }

    if (activeRouteLayer && activeRouteLayer.bringToFront) activeRouteLayer.bringToFront();
    if (markersLayer && markersLayer.bringToFront) markersLayer.bringToFront();

    if (bounds.isValid()) {
      map.fitBounds(bounds.pad(0.18), { maxZoom: 13, animate: true });
    }

    const targetMarker = markerById.get(primary.facility.id_faskes);
    if (targetMarker) {
      targetMarker.openPopup();
    }
  }

  function focusRouteSegment(segmentIdx) {
    const line = routeSegmentLayers[segmentIdx];
    if (line && map) {
      map.fitBounds(line.getBounds().pad(0.25), { maxZoom: 13, animate: true });
      line.openPopup();
    }
  }

  function focusFacility(facilityId) {
    const marker = markerById.get(facilityId);
    if (marker && map) {
      map.setView(marker.getLatLng(), 13, { animate: true });
      marker.openPopup();
    }
  }

  function resetView(allFacilities) {
    activeRouteLayer.clearLayers();
    renderFacilityMarkers(allFacilities, new Set());
    map.closePopup();
    if (defaultBounds && defaultBounds.isValid()) {
      map.fitBounds(defaultBounds, { animate: true });
    }
  }

  return {
    initMap,
    highlightRecommendation,
    focusFacility,
    focusRouteSegment,
    resetView,
    invalidateSize: () => map && map.invalidateSize(),
  };
})();
