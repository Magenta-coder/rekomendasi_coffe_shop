// Logika rekomendasi, sama dengan notebook Colab:
//  Tahap 1 (onboarding): Content-Based Filtering, TF-IDF + cosine similarity dari kalimat selera
//  Tahap 2 (feedback)  : cafe dinilai Cocok (+1) atau Tidak (−1)
//  Tahap 3 (CF)        : memory-based collaborative filtering dari cafe Cocok: User-KNN atau Item-KNN
// Bisa dipakai di browser (window.Rekom) maupun Node (module.exports) untuk pengujian.
(function (root) {
  "use strict";

  const EPS_POP = 1e-6;   // pemecah seri di Tahap 3, sama dengan notebook

  function jarakKm(lat1, lng1, lat2, lng2) {
    const r = Math.PI / 180;
    const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(a));
  }

  // ---------- filter eksplisit (sama dengan saringan_cafe di notebook) ----------
  // Nilai yang tidak diketahui (null) tidak lolos filter yang aktif.
  function keMenit(teks, boleh24) {
    if (typeof teks !== "string") return null;
    const m = /^(\d{1,2}):(\d{2})$/.exec(teks.trim());
    if (!m) return null;
    const jam = Number(m[1]), menit = Number(m[2]);
    if (menit > 59) return null;
    if (jam === 24 && menit === 0 && boleh24) return 1440;
    return jam <= 23 ? jam * 60 + menit : null;
  }

  // true = buka, false = tutup, null = tidak diketahui
  function statusBuka(c, menit) {
    if (c.is_24jam === true) return true;
    const buka = keMenit(c.jam_buka, false), tutup = keMenit(c.jam_tutup, true);
    if (buka == null || tutup == null || buka === tutup) return null;
    if (tutup > buka) return buka <= menit && menit < tutup;
    return menit >= buka || menit < tutup;                 // lintas tengah malam
  }

  function buatModel(data) {
    const meta = data.meta;
    const slang = data.teks.slang;
    const stop = new Set(data.teks.stopword);
    const vocab = new Map(data.vocab.map((w, i) => [w, i]));
    const idf = data.idf;
    const cafe = data.cafe;
    const n = cafe.length;
    const pop = cafe.map((c) => Math.log1p(c.suka || 0));

    // ---------- Tahap 1: profil item TF-IDF (rumus TfidfVectorizer: tf × idf, lalu panjang vektor = 1) ----------
    const vek = cafe.map((c) => {
      const v = new Map();
      let s = 0;
      for (const [t, k] of c.tf) { const w = k * idf[t]; v.set(t, w); s += w * w; }
      const z = Math.sqrt(s) || 1;
      v.forEach((w, t) => v.set(t, w / z));
      return v;
    });

    function bersihkan(teks) {
      if (typeof teks !== "string") return "";
      let t = teks.toLowerCase();
      t = t.replace(/https?:\/\/\S+|www\.\S+/g, " ");
      t = t.replace(/\(diterjemahkan oleh google\)[\s\S]*?\(asli\)/g, " ");
      t = t.replace(/\(translated by google\)[\s\S]*?\(original\)/g, " ");
      t = t.replace(/[^a-z0-9\s]/g, " ");
      t = t.replace(/(.)\1{2,}/g, "$1");
      const kata = t.split(/\s+/).filter(Boolean).map((w) => (Object.prototype.hasOwnProperty.call(slang, w) ? slang[w] : w));
      return kata.join(" ").split(/\s+/).filter((w) => w && !stop.has(w) && w.length > 1 && !/^\d+$/.test(w)).join(" ");
    }

    // Profil user dari kalimat selera: vektor TF-IDF dengan kosakata yang sama, panjang 1
    function profilKalimat(q) {
      const p = new Map();
      for (const w of bersihkan(q).split(" ")) if (vocab.has(w)) { const t = vocab.get(w); p.set(t, (p.get(t) || 0) + 1); }
      let s = 0;
      p.forEach((k, t) => { const w = k * idf[t]; p.set(t, w); s += w * w; });
      const z = Math.sqrt(s);
      p.forEach((w, t) => p.set(t, w / z));
      return p;
    }

    // cosine similarity profil user × profil setiap cafe
    function skorCB(q) {
      const p = profilKalimat(q);
      if (!p.size) return null;
      return vek.map((v) => { let x = 0; p.forEach((w, t) => { const d = v.get(t); if (d) x += w * d; }); return x; });
    }

    // kata yang paling menyumbang ke cosine (untuk alasan di daftar)
    function kataPenentu(q, i, k = 3) {
      const p = profilKalimat(q), v = vek[i], hasil = [];
      p.forEach((w, t) => { const d = v.get(t); if (d) hasil.push([data.vocab[t], w * d]); });
      return hasil.sort((a, b) => b[1] - a[1]).slice(0, k).map((x) => x[0]);
    }

    // ---------- Tahap 3: memory-based collaborative filtering ----------
    const keranjang = data.keranjang || [];                  // cafe yang disukai setiap user anonim (≥2 cafe)
    const ukParam = meta.user_knn || { k: 20, shrink: 2 };
    const ikParam = meta.item_knn || { shrink: 10 };

    // User-KNN: cosine antara vektor Cocok pengunjung dan vektor suka user lain, dikali shrinkage c/(c+s)
    function tetangga(cocok) {
      const x = new Set(cocok), nx = Math.sqrt(x.size), hasil = [];
      keranjang.forEach((b, u) => {
        let c = 0;
        for (const i of b) if (x.has(i)) c += 1;
        if (!c) return;
        let sim = c / (Math.sqrt(b.length) * nx);
        if (ukParam.shrink) sim *= c / (c + ukParam.shrink);
        hasil.push([u, sim]);
      });
      hasil.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
      return ukParam.k ? hasil.slice(0, ukParam.k) : hasil;
    }

    function skorUser(cocok) {
      const s = pop.map((p) => EPS_POP * p);
      const tg = tetangga(cocok);
      for (const [u, w] of tg) for (const i of keranjang[u]) s[i] += w;
      return { skor: s, tetangga: tg };
    }

    // Item-KNN: skor cafe i = Σ kemiripan(i, j) untuk cafe j yang dinilai Cocok
    function skorItem(cocok) {
      const s = pop.map((p) => EPS_POP * p);
      for (const j of cocok) for (const [i, w] of cafe[j].mirip_cf) s[i] += w;
      return { skor: s, tetangga: [] };
    }

    const metodeCF = meta.cf_web === "item" ? "item" : "user";
    const skorCF = (cocok) => (metodeCF === "item" ? skorItem(cocok) : skorUser(cocok));

    // alasan singkat untuk satu cafe di daftar Tahap 3
    function alasanCF(i, cocok, tg) {
      if (metodeCF === "item") {
        let terbaik = null, nilai = 0;
        for (const j of cocok) { const x = cafe[j].mirip_cf.find(([k]) => k === i); if (x && x[1] > nilai) { nilai = x[1]; terbaik = j; } }
        return terbaik != null ? `Sering disukai bersama ${cafe[terbaik].nama}` : "";
      }
      const x = new Set(cocok), hitung = new Map();
      let orang = 0;
      for (const [u] of tg) {
        const b = keranjang[u];
        if (!b.includes(i)) continue;
        orang += 1;
        for (const j of b) if (x.has(j)) hitung.set(j, (hitung.get(j) || 0) + 1);
      }
      if (!orang) return "";
      const j = [...hitung].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
      return `Disukai ${orang} orang yang juga menyukai ${cafe[j].nama}`;
    }

    /**
     * opsi: { tahap: "cb" | "cf", kueri, cocok: [id], tidak: [id], filter, lokasi, urut }
     * Tahap "cb": kalimat → Content-Based (tanpa kalimat: urut rating Bayesian).
     * Tahap "cf": cafe Cocok → User-KNN / Item-KNN.
     * Cafe yang dinilai Tidak selalu disembunyikan.
     */
    function rekomendasi(opsi) {
      const o = Object.assign({ tahap: "cb", kueri: "", cocok: [], tidak: [], filter: {}, lokasi: null, urut: "cocok" }, opsi);
      const f = Object.assign({ wifi: false, wfa: false, parkir: false, parkirGratis: false, hargaMaks: 0, bukaPada: null,
        jenis: [], minRating: 0, radiusKm: 0 }, o.filter);
      const menitBuka = f.bukaPada ? keMenit(f.bukaPada, false) : null;
      let skor, kueriKosong = false, tg = [];
      const keluar = new Set(o.tidak);
      if (o.tahap === "cf" && o.cocok.length) {
        const r = skorCF(o.cocok);
        skor = r.skor; tg = r.tetangga;
        o.cocok.forEach((i) => keluar.add(i));              // cafe yang sudah dinilai tidak direkomendasikan lagi
      } else if (o.kueri) {
        skor = skorCB(o.kueri);
        if (skor) skor = skor.map((x) => (x > 0 ? x : -Infinity));   // hanya cafe yang ulasannya memuat kata kalimatmu
        else kueriKosong = true;
      } else {
        skor = cafe.map((c) => c.rating_bayes);
      }
      const jenisSet = new Set(f.jenis);
      const hasil = [];
      let disembunyikan = 0;
      if (skor) for (let i = 0; i < n; i++) {
        const c = cafe[i];
        if (!isFinite(skor[i])) continue;
        if (keluar.has(i)) { if (o.tidak.includes(i)) disembunyikan += 1; continue; }
        if (f.wifi && !c.wifi) continue;
        if (f.wfa && !c.wfa) continue;
        if (jenisSet.size && !c.jenis.some((j) => jenisSet.has(j))) continue;
        if (f.parkir && c.parkir !== true) continue;
        if (f.parkirGratis && c.parkir_gratis !== true) continue;
        if (f.hargaMaks && !(c.range_harga && c.range_harga.max <= f.hargaMaks)) continue;
        if (menitBuka != null && statusBuka(c, menitBuka) !== true) continue;
        if (f.minRating && !(c.rating != null && c.rating >= f.minRating)) continue;
        const jarak = o.lokasi ? jarakKm(o.lokasi.lat, o.lokasi.lng, c.lat, c.lng) : null;
        if (jarak != null && f.radiusKm && jarak > f.radiusKm) continue;
        hasil.push({ id: i, skor: skor[i], jarak });
      }
      if (o.urut === "jarak" && o.lokasi) hasil.sort((a, b) => a.jarak - b.jarak || b.skor - a.skor);
      else hasil.sort((a, b) => b.skor - a.skor || a.id - b.id);
      return { daftar: hasil, kueriKosong, tetangga: tg, disembunyikan };
    }

    function mirip(id, k) {
      return cafe[id].mirip_cb.slice(0, k || 5).map(([j, s]) => ({ id: j, skor: s }));
    }

    function cari(nama) {
      const q = nama.trim().toLowerCase();
      if (!q) return [];
      return cafe.filter((c) => c.nama.toLowerCase().includes(q)).slice(0, 8);
    }

    return { cafe, meta, evaluasi: data.evaluasi, jenis: data.jenis, metodeCF, keMenit, statusBuka, bersihkan, profilKalimat, skorCB, kataPenentu,
             tetangga, skorUser, skorItem, skorCF, alasanCF, rekomendasi, mirip, cari, jarakKm };
  }

  const api = { buatModel, jarakKm, keMenit, statusBuka };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Rekom = api;
})(typeof window !== "undefined" ? window : globalThis);