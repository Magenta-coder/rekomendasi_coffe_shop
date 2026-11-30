// Logika rekomendasi & asisten, sama dengan notebook Colab:
//  - pencarian: Query Likelihood (add-one/Laplace atau Jelinek-Mercer) + ranker (prior rating Bayesian)
//  - favorit: Hybrid-web = Content-Based + Item-KNN + Graph RWR (personalized PageRank)
//  - asisten RAG: retriever -> ranker -> generator template dengan kutipan, plus penolakan (negative rejection)
// Bisa dipakai di browser (window.Rekom) maupun Node (module.exports) untuk pengujian.
(function (root) {
  "use strict";

  const NAMA_JENIS = { coffee: "kopi", tea: "teh", nusantara: "nusantara", milk: "susu", dessert: "dessert", "non-coffee": "non-kopi", western: "western", japanese: "jepang" };

  function jarakKm(lat1, lng1, lat2, lng2) {
    const r = Math.PI / 180;
    const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(a));
  }

  function norm01(arr, mask) {
    let lo = Infinity, hi = -Infinity;
    arr.forEach((x, i) => { if (mask && !mask[i]) return; if (x < lo) lo = x; if (x > hi) hi = x; });
    return arr.map((x) => (hi > lo ? (x - lo) / (hi - lo) : 0));
  }

  function buatModel(data) {
    const meta = data.meta;
    const slang = data.teks.slang;
    const stop = new Set(data.teks.stopword);
    const vocab = new Map(data.vocab.map((w, i) => [w, i]));
    const V = data.vocab.length;
    const pc = data.pc;
    const cafe = data.cafe;
    const n = cafe.length;
    const tf = cafe.map((c) => new Map(c.tf));
    const ret = meta.retriever;            // { metode: "laplace" | "jm", lambda }
    const wPrior = meta.w_prior;
    const ambang = meta.ambang_tolak;
    const pop = cafe.map((c) => c.pop);
    const ub = meta.umpan_balik || { mu: 0.3, m: 10, maxdf: 0.5, gamma: 0, bobot_positif: 0.5, mirip_kueri: 0.5 };
    const df = new Array(V).fill(0);                 // jumlah cafe yang memuat tiap kata
    tf.forEach((m) => m.forEach((_, t) => { df[t] += 1; }));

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

    // token unik query + id kata yang ada di kosakata (dengan pengulangan, untuk skor QL)
    function token(q) {
      const semua = bersihkan(q).split(" ").filter(Boolean);
      const unik = [...new Set(semua)];
      const ids = semua.filter((w) => vocab.has(w)).map((w) => vocab.get(w));
      const idsUnik = [...new Set(ids)];
      return { unik, ids, idsUnik };
    }

    // Retriever: Query Likelihood, dihitung di log space
    function skorQL(ids) {
      const s = new Array(n).fill(0);
      for (let d = 0; d < n; d++) {
        const nd = cafe[d].nd, m = tf[d];
        let x = 0;
        for (const t of ids) {
          const c = m.get(t) || 0;
          if (ret.metode === "laplace") x += Math.log((c + 1) / (nd + V));
          else if (c > 0 && nd > 0) x += Math.log1p((ret.lambda * c / nd) / ((1 - ret.lambda) * pc[t]));
        }
        s[d] = x;
      }
      return s;
    }

    function jumlahCocok(idsUnik) {
      return tf.map((m) => idsUnik.reduce((a, t) => a + (m.has(t) ? 1 : 0), 0));
    }

    // ---------- Umpan balik relevansi (sama dengan notebook B.4) ----------
    // Model relevansi RM3: P(t|R) = rata-rata tf/N_D di cafe yang dinilai cocok; ambil m kata dengan
    // P(t|R)·log(P(t|R)/P(t|C)) terbesar, lewati kata yang muncul di lebih dari maxdf bagian koleksi.
    function ekspansiRM(R) {
      if (!R.length) return [];
      const P = new Map();
      for (const d of R) {
        const nd = cafe[d].nd;
        if (nd > 0) for (const [t, c] of tf[d]) P.set(t, (P.get(t) || 0) + c / nd);
      }
      const kand = [];
      for (const [t, p0] of P) {
        const p = p0 / R.length;
        if (df[t] / n > ub.maxdf || df[t] < (ub.mindf || 1)) continue;
        const kl = p * Math.log(p / pc[t]);
        if (kl > 0) kand.push([t, p, kl]);
      }
      kand.sort((x, y) => y[2] - x[2] || x[0] - y[0]);
      const top = kand.slice(0, ub.m);
      const z = top.reduce((a, x) => a + x[1], 0);
      return top.map(([t, p]) => [t, p / z]);
    }

    // P(t|Q') = (1 − μ)·P(t|Q) + μ·P(t|R)
    function bobotQuery(q, R) {
      const { ids } = token(q);
      if (!ids.length) return { bobot: new Map(), ekspansi: [] };
      const bobot = new Map();
      const a = R.length ? 1 - ub.mu : 1;
      for (const t of ids) bobot.set(t, (bobot.get(t) || 0) + a / ids.length);
      const ekspansi = ekspansiRM(R);
      for (const [t, p] of ekspansi) bobot.set(t, (bobot.get(t) || 0) + ub.mu * p);
      return { bobot, ekspansi };
    }

    // Σ_t P(t|Q')·log P(t|D)
    function skorBerbobot(bobot) {
      const s = new Array(n).fill(0);
      for (let d = 0; d < n; d++) {
        const nd = cafe[d].nd, m = tf[d];
        let x = 0;
        for (const [t, w] of bobot) {
          const c = m.get(t) || 0;
          if (ret.metode === "laplace") x += w * Math.log((c + 1) / (nd + V));
          else if (c > 0 && nd > 0) x += w * Math.log1p((ret.lambda * c / nd) / ((1 - ret.lambda) * pc[t]));
        }
        s[d] = x;
      }
      return s;
    }

    // Dua query dianggap serupa kalau himpunan katanya cukup tumpang tindih (Jaccard)
    function miripKueri(a, b) {
      const A = new Set(bersihkan(a).split(" ").filter(Boolean)), B = new Set(bersihkan(b).split(" ").filter(Boolean));
      if (!A.size && !B.size) return true;
      if (!A.size || !B.size) return false;
      let irisan = 0;
      A.forEach((w) => { if (B.has(w)) irisan += 1; });
      return irisan / (A.size + B.size - irisan) >= ub.mirip_kueri;
    }

    function penilaianUntuk(q, nilai) {
      const R = [], N = [];
      for (const x of nilai || []) {
        if (!miripKueri(x.q, q)) continue;
        if (x.v > 0) R.push(x.id); else N.push(x.id);
      }
      return { R: [...new Set(R)], N: [...new Set(N)] };
    }

    // Ranker: skor retriever (dinormalisasi di antara cafe yang memuat kata query) + prior rating Bayesian
    function rankKueri(q, R = [], N = []) {
      const { bobot, ekspansi } = bobotQuery(q, R);
      if (!bobot.size) return null;
      const kata = [...bobot.keys()];
      const ok = tf.map((m) => kata.some((t) => m.has(t)));
      if (!ok.some(Boolean)) return null;
      const sr = norm01(skorBerbobot(bobot), ok);
      let z = sr.map((x, i) => (ok[i] ? (1 - wPrior) * x + wPrior * pop[i] : -Infinity));
      if (ub.gamma > 0 && N.length) {
        const pen = norm01(rataMirip(N, "mirip_cb"));
        z = z.map((x, i) => x - ub.gamma * pen[i]);
      }
      z.ekspansi = ekspansi.map(([t]) => data.vocab[t]);
      return z;
    }

    // Rata-rata vektor kemiripan dari cafe favorit (PageRank linear: banyak titik awal = rata-rata)
    // benih: daftar id, atau daftar [id, bobot]
    function rataMirip(benih, kunci) {
      if (!benih.length) return null;
      const pasang = benih.map((b) => (Array.isArray(b) ? b : [b, 1]));
      const tot = pasang.reduce((a, [, w]) => a + w, 0);
      const s = new Array(n).fill(0);
      for (const [id, bw] of pasang) for (const [j, w] of cafe[id][kunci]) s[j] += (bw / tot) * w;
      return s;
    }

    function skorFavorit(favIds, alpha) {
      if (!favIds.length) return null;                 // favIds: id atau [id, bobot]
      const b = meta.bobot_web;                         // bobot hasil tuning: cb, cf (Item-KNN), graf (RWR)
      const kolab = b.cf + b.graf || 1;
      const w = { cb: alpha, cf: (1 - alpha) * b.cf / kolab, graf: (1 - alpha) * b.graf / kolab };
      const cb = norm01(rataMirip(favIds, "mirip_cb")), cf = norm01(rataMirip(favIds, "mirip_cf")), gr = norm01(rataMirip(favIds, "mirip_graf"));
      return cb.map((x, i) => w.cb * x + w.cf * cf[i] + w.graf * gr[i]);
    }

    /**
     * opsi: { kueri, favorit, alpha, filter:{wifi,wfa,jenis,minRating,radiusKm}, lokasi, urut }
     * Tanpa kueri & favorit: urut rating Bayesian. Kueri: ranker QL. Favorit: Hybrid-web. Keduanya: rata-rata.
     */
    function rekomendasi(opsi) {
      const o = Object.assign({ kueri: "", favorit: [], alpha: null, filter: {}, lokasi: null, urut: "cocok" }, opsi);
      const f = Object.assign({ wifi: false, wfa: false, jenis: [], minRating: 0, radiusKm: 0 }, o.filter);
      const alpha = o.alpha == null ? meta.alpha_default : o.alpha;
      const nilai = o.nilai || [];
      let R = [], N = [];
      if (o.kueri) ({ R, N } = penilaianUntuk(o.kueri, nilai));
      else N = [...new Set(nilai.filter((x) => x.v < 0 && !x.q).map((x) => x.id))];
      const sk = o.kueri ? rankKueri(o.kueri, R, N) : null;
      // benih rekomendasi: favorit (bobot 1) + cafe yang pernah dinilai cocok (bobot_positif)
      const benih = o.favorit.map((id) => [id, 1]);
      const sudah = new Set(o.favorit);
      for (const x of nilai) if (x.v > 0 && !sudah.has(x.id)) { benih.push([x.id, ub.bobot_positif]); sudah.add(x.id); }
      const sf = skorFavorit(o.kueri ? o.favorit : benih, alpha);
      let skor;
      if (sk && sf) skor = sk.map((x, i) => (isFinite(x) ? 0.5 * x + 0.5 * sf[i] : -Infinity));
      else skor = sk || sf || cafe.map((c) => c.rating_bayes);

      const fav = new Set(o.favorit), jenisSet = new Set(f.jenis), sembunyi = new Set(N);
      const hasil = [];
      let disembunyikan = 0;
      for (let i = 0; i < n; i++) {
        const c = cafe[i];
        if (fav.has(i) || !isFinite(skor[i])) continue;
        if (sembunyi.has(i)) { disembunyikan += 1; continue; }
        if (f.wifi && !c.wifi) continue;
        if (f.wfa && !c.wfa) continue;
        if (jenisSet.size && !c.jenis.some((j) => jenisSet.has(j))) continue;
        if (f.minRating && c.rating < f.minRating) continue;
        const jarak = o.lokasi ? jarakKm(o.lokasi.lat, o.lokasi.lng, c.lat, c.lng) : null;
        if (jarak != null && f.radiusKm && jarak > f.radiusKm) continue;
        hasil.push({ id: i, skor: skor[i], jarak });
      }
      if (o.urut === "jarak" && o.lokasi) hasil.sort((a, b) => a.jarak - b.jarak || b.skor - a.skor);
      else hasil.sort((a, b) => b.skor - a.skor || a.id - b.id);
      return { daftar: hasil, kueriKosong: !!o.kueri && !sk,
        umpanBalik: { cocok: o.kueri ? R.length : benih.length - o.favorit.length, tidak: N.length, disembunyikan,
                      ekspansi: (sk && sk.ekspansi) || [] } };
    }

    // ---------- Generator (template) ----------
    const fmtRating = (x) => x.toFixed(1).replace(".", ",");
    function jawab(q, topIds) {
      const { unik, ids, idsUnik } = token(q);
      const tolak = (pesan) => ({ tolak: true, teks: pesan, item: [], bukti: [] });
      if (!unik.length || !idsUnik.length) return tolak(`Saya tidak menemukan coffee shop yang ulasannya cukup membahas “${q}”. Coba kata lain.`);
      const M = jumlahCocok(idsUnik);
      if (Math.max(...M) / unik.length < ambang) return tolak(`Saya tidak menemukan coffee shop yang ulasannya cukup membahas “${q}”. Coba kata lain.`);
      let top = topIds;
      if (!top) {
        const s = rankKueri(q);
        top = s.map((x, i) => [x, i]).filter((p) => isFinite(p[0])).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, 3).map((p) => p[1]);
      }
      const kataTeks = new Set(idsUnik.map((t) => data.vocab[t]));
      const baris = [`Untuk “${q}”, ini ${top.length} coffee shop yang ulasannya paling cocok:`];
      const item = [], bukti = [];
      top.forEach((i, k) => {
        const c = cafe[i];
        const fakta = [`★ ${fmtRating(c.rating)}`];
        const jenis = c.jenis.map((j) => NAMA_JENIS[j] || j);
        if (jenis.length) fakta.push("menu " + jenis.join(", "));
        if (c.wifi) fakta.push("ada WiFi");
        if (c.wfa) fakta.push("bisa untuk kerja");
        const cocok = idsUnik.filter((t) => tf[i].has(t)).map((t) => [data.vocab[t], tf[i].get(t)])
          .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).slice(0, 3);
        const sebut = cocok.map(([w, x]) => `“${w}” (${x}×)`).join(", ");
        let kal = `${k + 1}. ${c.nama} (${fakta.join("; ")}). Ulasannya menyebut ${sebut}.`;
        const cup = (c.cuplikan || []).find((x) => bersihkan(x.t).split(" ").some((w) => kataTeks.has(w)));
        let ref = null;
        if (cup) {
          bukti.push({ cafe: i, t: cup.t, r: cup.r });
          ref = bukti.length;
          kal += ` Seorang pengulas menulis: “${cup.t}” [${ref}]`;
        } else {
          kal += " Cuplikan ulasan yang tersimpan tidak memuat kata itu secara langsung.";
        }
        baris.push(kal);
        item.push({ id: i, no: k + 1, fakta, cocok, cuplikan: cup ? cup.t : null, ref });
      });
      return { tolak: false, teks: baris.join("\n"), item, bukti };
    }

    function mirip(id, jenis, k) {
      const kunci = { cb: "mirip_cb", cf: "mirip_cf", graf: "mirip_graf" }[jenis];
      return cafe[id][kunci].slice(0, k || 5).map(([j, s]) => ({ id: j, skor: s }));
    }

    function cari(nama) {
      const q = nama.trim().toLowerCase();
      if (!q) return [];
      return cafe.filter((c) => c.nama.toLowerCase().includes(q)).slice(0, 8);
    }

    return { cafe, meta, evaluasi: data.evaluasi, jenis: data.jenis, bersihkan, token, skorQL, rankKueri, ekspansiRM, bobotQuery,
             skorBerbobot, miripKueri, penilaianUntuk, rekomendasi, jawab, mirip, cari, jarakKm };
  }

  const api = { buatModel, jarakKm, NAMA_JENIS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Rekom = api;
})(typeof window !== "undefined" ? window : globalThis);
