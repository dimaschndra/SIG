/**
 * referralEngine.js
 * Mesin Pendukung Keputusan (DSS) Rujukan Kesehatan Berjenjang & Lintas Batas
 * Berbasis data riil: matriks_rekomendasi_penyakit.csv, faskes_titik_semua.csv,
 * rute_alur_rujukan.geojson, dan layanan_sirs_rs.csv.
 */
window.WebGISReferralEngine = (function () {
  "use strict";

  function buildGraph(routesGeoJSON) {
    const adj = new Map();
    const features = (routesGeoJSON && routesGeoJSON.features) || [];

    for (const feat of features) {
      const p = feat.properties || {};
      const from = p.asal_id;
      const to = p.tujuan_id;
      if (!from || !to) continue;

      if (!adj.has(from)) adj.set(from, []);
      adj.get(from).push({
        from,
        to,
        id_rute: p.id_rute,
        nama_rute: p.nama_rute,
        tipe_rujukan: p.tipe_rujukan,
        kategori_rujukan: p.kategori_rujukan,
        jarak_km: Number.parseFloat(p.jarak_jalan_km) || 0,
        menit: Number.parseFloat(p.estimasi_menit) || 0,
        status_rute: p.status_rute || "Rute Jaringan Jalan Riil (OSRM)",
        coordinates:
          feat.geometry && feat.geometry.type === "LineString"
            ? feat.geometry.coordinates
            : [],
      });
    }
    return adj;
  }

  /**
   * Dijkstra shortest path berdasarkan jarak_km dari startId ke targetId.
   */
  function findShortestPath(adj, startId, targetId) {
    if (startId === targetId) {
      return {
        segments: [],
        totalKm: 0,
        totalMenit: 0,
        hops: [startId],
      };
    }

    const dist = new Map([[startId, 0]]);
    const prev = new Map();
    const visited = new Set();
    const queue = [{ id: startId, d: 0 }];

    while (queue.length > 0) {
      queue.sort((a, b) => a.d - b.d);
      const { id: curr, d } = queue.shift();
      if (visited.has(curr)) continue;
      visited.add(curr);

      if (curr === targetId) break;

      const edges = adj.get(curr) || [];
      for (const edge of edges) {
        const nd = d + edge.jarak_km;
        if (!dist.has(edge.to) || nd < dist.get(edge.to)) {
          dist.set(edge.to, nd);
          prev.set(edge.to, { from: curr, edge });
          queue.push({ id: edge.to, d: nd });
        }
      }
    }

    if (!prev.has(targetId)) return null;

    const segments = [];
    const hops = [targetId];
    let curr = targetId;
    while (prev.has(curr)) {
      const step = prev.get(curr);
      segments.unshift(step.edge);
      hops.unshift(step.from);
      curr = step.from;
    }

    const totalKm = segments.reduce((s, e) => s + e.jarak_km, 0);
    const totalMenit = segments.reduce((s, e) => s + e.menit, 0);

    return {
      segments,
      totalKm: Number(totalKm.toFixed(2)),
      totalMenit: Number(totalMenit.toFixed(1)),
      hops,
    };
  }

  /**
   * Menentukan daftar ID fasilitas yang memenuhi syarat klinis berdasarkan
   * kategori_kasus di matriks_rekomendasi_penyakit.csv.
   */
  function getEligibleTargets(diseaseRow, originPuskesmasList, facilitiesById) {
    const kasus = (diseaseRow.kategori_kasus || "").toLowerCase();
    const tingkat = (diseaseRow.tingkat_kegawatan || "").toLowerCase();
    const allFacilities = Array.from(facilitiesById.values());
    const allHospitals = allFacilities.filter((f) => f.jenis_faskes !== "Puskesmas");
    const byKelas = (kelasArr) =>
      allHospitals
        .filter((f) => kelasArr.includes((f.kelas_faskes || "").toUpperCase()))
        .map((f) => f.id_faskes);

    // 1. Primer (Non-Spesialistik): ditangani di Puskesmas kecamatan asal
    if (tingkat.includes("primer") && !tingkat.includes("rawat inap")) {
      return {
        mode: "LOCAL_FKTP",
        targetIds: originPuskesmasList.map((p) => p.id_faskes),
      };
    }

    // 2. Akut / Rawat Inap Tingkat Pertama
    if (tingkat.includes("rawat inap tingkat pertama") || kasus.includes("diare")) {
      const rawatInapLocal = originPuskesmasList.filter((p) =>
        (p.kategori_faskes || "").toLowerCase().includes("rawat inap")
      );
      const rsAnak = allHospitals
        .filter((f) => f.poli_anak || ["B", "C"].includes((f.kelas_faskes || "").toUpperCase()))
        .map((f) => f.id_faskes);

      if (rawatInapLocal.length > 0) {
        return {
          mode: "LOCAL_OR_ESC_C",
          localIds: rawatInapLocal.map((p) => p.id_faskes),
          targetIds: rsAnak,
        };
      }
      return {
        mode: "REFERRAL",
        targetIds: rsAnak,
      };
    }

    // 3. Tersier Katastropik / Onkologi (RS Kelas A)
    if (tingkat.includes("tersier") || kasus.includes("koroner") || kasus.includes("kanker")) {
      return {
        mode: "REFERRAL",
        targetIds: byKelas(["A"]),
      };
    }

    // 4. Neurologi / Bedah Saraf Akut (RS Kelas B / Kelas A)
    if (tingkat.includes("neurologi") || kasus.includes("stroke")) {
      return {
        mode: "REFERRAL",
        targetIds: byKelas(["A", "B"]),
      };
    }

    // 5. Penyakit Kronis Khusus (Hemodialisa)
    if (kasus.includes("hemodialisa") || kasus.includes("gagal ginjal")) {
      return {
        mode: "REFERRAL",
        targetIds: allHospitals
          .filter((f) => f.hemodialisa || (f.layanan_unggulan || "").toLowerCase().includes("hemodialisa"))
          .map((f) => f.id_faskes),
      };
    }

    // 6. Kegawatdaruratan KIA (PONEK / RSIA / Kelas C & B)
    if (tingkat.includes("kia") || kasus.includes("preeklamsia")) {
      return {
        mode: "REFERRAL",
        targetIds: byKelas(["B", "C"]),
      };
    }

    // 7. Spesialistik Dasar (RS Kelas C & B, termasuk RSUD baru yang ditambahkan admin)
    return {
      mode: "REFERRAL",
      targetIds: byKelas(["B", "C"]),
    };
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  function classifyReferralType(targetFacility) {
    if (!targetFacility) return "-";
    if (targetFacility.jenis_faskes === "Puskesmas") {
      return "Layanan Primer Setempat (FKTP Kab. Lampung Timur)";
    }
    const kab = (targetFacility.kab_kota || "").toLowerCase();
    if (kab.includes("lampung timur")) {
      return "Rujukan Internal Lampung Timur";
    }
    if (kab.includes("metro")) {
      return "Rujukan Lintas Batas (Kota Metro)";
    }
    if (kab.includes("bandar lampung")) {
      return "Rujukan Lintas Batas (Kota Bandar Lampung)";
    }
    return "Rujukan Lintas Batas";
  }

  function formatPoliList(facility) {
    const map = [
      ["poli_dalam", "Penyakit Dalam"],
      ["poli_anak", "Anak"],
      ["poli_obgyn", "Obgyn/Kandungan"],
      ["poli_bedah", "Bedah"],
      ["poli_jantung", "Jantung"],
      ["hemodialisa", "Hemodialisa"],
      ["poli_saraf", "Saraf"],
    ];
    return map.filter(([key]) => facility[key]).map(([, label]) => label);
  }

  function buildReasons({
    candidate,
    nextCandidate,
    diseaseRow,
    sirsServices,
    originKecamatan,
  }) {
    const f = candidate.facility;
    const reasons = [];

    // 1. Kesesuaian kelas / jenjang layanan
    reasons.push(
      `Kesesuaian jenjang layanan: kondisi "${diseaseRow.kategori_kasus}" (${diseaseRow.tingkat_kegawatan}) sesuai ditangani di ${f.nama_faskes} (${
        f.kelas_faskes === "FKTP" ? "FKTP / Puskesmas" : "RS Kelas " + f.kelas_faskes
      }) mengikuti alur "${diseaseRow.alur_spasial}".`
    );

    // 2. Layanan / spesialisasi tercantum pada data profil / SIRS
    const poliList = formatPoliList(f);
    const sirsMatches = (sirsServices || []).filter(
      (s) =>
        (s.nama_rs || "").toLowerCase().includes("urip") &&
        (f.nama_faskes || "").toLowerCase().includes("urip")
    );
    let layananText = f.layanan_unggulan || f.tingkat_pelayanan || "-";
    if (poliList.length > 0) {
      layananText += ` | Poli aktif terdata: ${poliList.join(", ")}`;
    }
    if (sirsMatches.length > 0) {
      layananText += ` | Tercantum ${sirsMatches.length} layanan pada profil RS Online Kemenkes (SIRS)`;
    }
    reasons.push(`Profil layanan fasilitas: ${layananText}.`);

    // 3. Aksesibilitas jarak / rute terdekat
    if (candidate.isLocal) {
      reasons.push(
        `Aksesibilitas terdekat: berada langsung di wilayah Kecamatan ${originKecamatan} sehingga tidak memerlukan rujukan lintas batas pada tahap awal.`
      );
    } else {
      let distReason = `Aksesibilitas rute jalan terpendek: estimasi ${candidate.totalKm} km (${candidate.totalMenit} menit) dari ${candidate.originFacility.nama_faskes} via jaringan jalan OSRM`;
      if (candidate.hops.length > 2) {
        distReason += ` melalui jalur berjenjang (${candidate.hopNames.join("  ke  ")})`;
      }
      if (nextCandidate) {
        distReason += `, lebih dekat dibandingkan kandidat alternatif ${nextCandidate.facility.nama_faskes} (${nextCandidate.totalKm} km / ${nextCandidate.totalMenit} menit)`;
      }
      reasons.push(distReason + ".");
    }

    // 4. Keterangan kapasitas/indikator terdata (bukan dummy & bukan real-time)
    if (f.tempat_tidur_total > 0) {
      reasons.push(
        `Kapasitas terdata di profil fasilitas: ${f.tempat_tidur_total} tempat tidur total (${f.tempat_tidur_reguler} reguler). Catatan: angka ini berasal dari data profil fasilitas terdata, bukan data dummy dan bukan ketersediaan bed real-time.`
      );
    } else {
      reasons.push(
        `Indikator fasilitas: ${f.kategori_faskes} (${f.tingkat_pelayanan}). Catatan: bukan data dummy dan tidak menampilkan ketersediaan bed real-time.`
      );
    }

    return reasons;
  }

  /**
   * Menghitung rekomendasi utama, alternatif terdekat, dan ringkasan asal.
   */
  function recommend({
    originKecamatan,
    originFacilityId,
    kategoriKasus,
    facilities,
    routesGeoJSON,
    diseaseMatrix,
    sirsServices,
  }) {
    const facilitiesById = new Map(facilities.map((f) => [f.id_faskes, f]));
    const allKecPuskesmas = facilities.filter(
      (f) => f.jenis_faskes === "Puskesmas" && f.kecamatan === originKecamatan
    );
    const selectedOrigin = originFacilityId
      ? allKecPuskesmas.filter((f) => f.id_faskes === originFacilityId)
      : allKecPuskesmas;
    const originPuskesmasList = selectedOrigin.length > 0 ? selectedOrigin : allKecPuskesmas;
    const diseaseRow = diseaseMatrix.find((d) => d.kategori_kasus === kategoriKasus);

    if (!diseaseRow || originPuskesmasList.length === 0) {
      return null;
    }

    const adj = buildGraph(routesGeoJSON);
    const eligibility = getEligibleTargets(diseaseRow, originPuskesmasList, facilitiesById);
    const candidates = [];

    // Jika ditangani di Puskesmas setempat (Primer / Rawat Inap Lokal)
    if (eligibility.mode === "LOCAL_FKTP" || eligibility.mode === "LOCAL_OR_ESC_C") {
      const localIds = eligibility.localIds || eligibility.targetIds;
      for (const id of localIds) {
        const fac = facilitiesById.get(id);
        if (!fac) continue;
        candidates.push({
          facility: fac,
          originFacility: fac,
          isLocal: true,
          totalKm: 0,
          totalMenit: 0,
          segments: [],
          hops: [fac.id_faskes],
          hopNames: [fac.nama_faskes],
        });
      }
    }

    // Evaluasi rute dari setiap Puskesmas di kecamatan asal ke setiap RS target eligible
    if (eligibility.mode !== "LOCAL_FKTP") {
      const bestPerTarget = new Map();
      for (const pkm of originPuskesmasList) {
        for (const targetId of eligibility.targetIds) {
          const targetFac = facilitiesById.get(targetId);
          if (!targetFac) continue;

          let path = findShortestPath(adj, pkm.id_faskes, targetId);
          if (!path && pkm.hasValidCoords && targetFac.hasValidCoords) {
            const straightKm = haversineKm(pkm.lat, pkm.lon, targetFac.lat, targetFac.lon);
            const estKm = Number((straightKm * 1.28).toFixed(2));
            const estMenit = Number(((estKm / 45) * 60).toFixed(1));
            path = {
              totalKm: estKm,
              totalMenit: estMenit,
              hops: [pkm.id_faskes, targetId],
              segments: [
                {
                  from: pkm.id_faskes,
                  to: targetId,
                  nama_rute: `${pkm.nama_faskes} → ${targetFac.nama_faskes}`,
                  jarak_km: estKm,
                  menit: estMenit,
                  status_rute: "Estimasi Jarak Langsung (Faskes Baru)",
                  coordinates: [
                    [pkm.lon, pkm.lat],
                    [targetFac.lon, targetFac.lat],
                  ],
                },
              ],
            };
          }
          if (!path) continue;

          const existing = bestPerTarget.get(targetId);
          if (!existing || path.totalKm < existing.totalKm) {
            bestPerTarget.set(targetId, {
              facility: targetFac,
              originFacility: pkm,
              isLocal: false,
              totalKm: path.totalKm,
              totalMenit: path.totalMenit,
              segments: path.segments,
              hops: path.hops,
              hopNames: path.hops.map((hid) => (facilitiesById.get(hid) || {}).nama_faskes || hid),
            });
          }
        }
      }

      const routedCandidates = Array.from(bestPerTarget.values()).sort(
        (a, b) => a.totalKm - b.totalKm
      );
      candidates.push(...routedCandidates);
    }

    if (candidates.length === 0) return null;

    const primary = candidates[0];
    const alternatives = candidates.slice(1, 3);
    const reasons = buildReasons({
      candidate: primary,
      nextCandidate: alternatives[0] || null,
      diseaseRow,
      sirsServices,
      originKecamatan,
    });

    return {
      originKecamatan,
      diseaseRow,
      primary,
      alternatives,
      originPuskesmasList,
      referralType: classifyReferralType(primary.facility),
      reasons,
    };
  }

  return {
    recommend,
    classifyReferralType,
  };
})();
