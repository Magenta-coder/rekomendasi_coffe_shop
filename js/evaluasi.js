// Mengisi tabel hasil evaluasi di cara-kerja.html dari data/cafe.js (hasil notebook Colab).
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const el = (tag, attr, teks) => {
    const e = document.createElement(tag);
    if (attr) for (const k in attr) if (attr[k] != null) e.setAttribute(k, attr[k]);
    if (teks != null) e.textContent = teks;
    return e;
  };
  const angka = (x, d = 0) => Number(x).toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });

  const data = window.DATA_CAFE;
  const ev = data && data.evaluasi;
  if (!ev || !ev.onboarding || !ev.cf) {
    $("#ketEval").textContent = "Hasil pengujian tidak bisa dimuat. Pastikan file data/cafe.js dari notebook terbaru ada di folder data, lalu muat ulang halaman ini.";
    $("#isiHasil").hidden = true;
    return;
  }
  const meta = data.meta || {};

  function tabel(t, model, nilai, metrik, dipakai) {
    const terbaik = {};
    metrik.forEach((k) => { terbaik[k] = Math.max(...model.map((m) => nilai[m][k])); });
    const tr = el("tr");
    tr.append(el("th", { scope: "col" }, "Metode"));
    metrik.forEach((k) => tr.append(el("th", { scope: "col" }, k)));
    const thead = el("thead"); thead.append(tr); t.append(thead);
    const tb = el("tbody");
    for (const m of model) {
      const r = el("tr", { class: m === dipakai ? "sorot" : null });
      const th = el("th", { scope: "row" }, m);
      if (m === dipakai) th.append(el("span", { class: "dipakai" }, "dipakai situs"));
      r.append(th);
      metrik.forEach((k) => r.append(el("td", { class: nilai[m][k] === terbaik[k] ? "terbaik" : null }, angka(nilai[m][k], 3))));
      tb.append(r);
    }
    t.append(tb);
  }

  const t1 = ev.onboarding, t3 = ev.cf, e2e = ev.e2e;
  const cbNama = t1.model.find((m) => m.startsWith("Content")) || t1.model[t1.model.length - 1];
  tabel($("#tabelT1"), t1.model, t1.nilai, ["MAP", "MRR", "P@5", "P@10", "R@10", "NDCG@10"], cbNama);
  tabel($("#tabelT3"), t3.model, t3.nilai, ["MAP", "MRR", "P@10", "R@10", "F1@10", "NDCG@10", "HR@10"], t3.dipakai);
  const e2eDipakai = e2e ? e2e.model.find((m) => m.startsWith(t3.dipakai.split(" ")[0])) : null;
  if (e2e) tabel($("#tabelE2E"), e2e.model, e2e.nilai, ["MAP", "P@10", "R@10", "NDCG@10"], e2eDipakai);

  // tandai metode CF yang dipakai di penjelasan Tahap 3
  const kode = meta.cf_web === "item" ? "item" : "user";
  document.querySelectorAll("[data-cf]").forEach((d) => {
    if (d.dataset.cf === kode) d.querySelector("dt").append(el("span", { class: "dipakai" }, "dipakai situs"));
  });
  if (meta.user_knn && meta.user_knn.k) $("#ketK").textContent = `Diambil ${meta.user_knn.k} orang yang paling mirip sebagai tetangga.`;
  if (meta.jumlah_cafe) $("#jmlCafe").textContent = angka(meta.jumlah_cafe);
  const jmlUlasan = meta.jumlah_ulasan_berating || meta.jumlah_ulasan;
  if (jmlUlasan) $("#jmlUlasan").textContent = angka(jmlUlasan);

  // Tahap 1 dengan filter eksplisit
  const fl = ev.filter;
  if (fl && fl.hasil && fl.hasil.length) {
    const t = $("#tabelFilter"), kolom = ["MAP", "MRR", "P@10", "NDCG@10"];
    const kand = Object.fromEntries((fl.ringkasan || []).map((r) => [r.kueri, r]));
    const tr = el("tr");
    tr.append(el("th", { scope: "col" }, "Kebutuhan"), el("th", { scope: "col" }, "Lolos filter"));
    kolom.forEach((k) => tr.append(el("th", { scope: "col" }, k)));
    const thead = el("thead"); thead.append(tr); t.append(thead);
    const tb = el("tbody");
    for (const r of fl.hasil) {
      const baris = el("tr");
      baris.append(el("th", { scope: "row" }, r.kueri), el("td", null, kand[r.kueri] ? angka(kand[r.kueri].kandidat) : "–"));
      kolom.forEach((k) => baris.append(el("td", null, r[k] == null ? "–" : angka(r[k], 3))));
      tb.append(baris);
    }
    t.append(tb);
    const takBisa = (fl.ringkasan || []).filter((r) => r.status !== "dievaluasi").map((r) => `"${r.kueri}"`);
    $("#ketFilter").textContent = "Lolos filter = jumlah coffee shop yang tersisa setelah filter dipasang. Metrik menilai urutan di dalam sisa tersebut." +
      (takBisa.length ? ` Kebutuhan ${takBisa.join(", ")} tidak dapat diuji karena tidak ada coffee shop yang lolos filternya.` : "");
  } else {
    $("#tabelFilter").closest(".gulir").previousElementSibling.hidden = true;
    $("#tabelFilter").closest(".gulir").hidden = true;
  }
  $("#ketEval").textContent = "Angka tebal adalah yang terbaik di kolomnya. Baris berwarna adalah metode yang dipakai situs ini.";

  // ringkasan dalam kalimat, dihitung dari angka di tabel
  const box = $("#ringkasHasil");
  const p = (t) => box.append(el("p", null, t));
  box.append(el("h3", null, "Cara membaca hasil ini"));
  const cb1 = t1.nilai[cbNama], rt1 = t1.nilai[t1.model.find((m) => m !== cbNama)];
  if (cb1 && rt1) p(`Tahap 1: dengan kalimat selera, 10 hasil teratas rata-rata berisi sekitar ${Math.round(cb1["P@10"] * 10)} coffee shop yang relevan (P@10 ${angka(cb1["P@10"], 3)}). Tanpa kalimat, hanya diurutkan dari rating, angkanya ${angka(rt1["P@10"], 3)}.`);
  const uk = t3.nilai["User-KNN (user-based)"], ik = t3.nilai["Item-KNN (item-based)"], pop = t3.nilai["Popularitas"], cb3 = t3.nilai["Content-Based"];
  if (uk && ik) {
    const [a, b, na, nb] = uk.MAP >= ik.MAP ? [uk, ik, "User-KNN", "Item-KNN"] : [ik, uk, "Item-KNN", "User-KNN"];
    p(`Tahap 3: ${na} mendapat MAP ${angka(a.MAP, 3)}, lebih tinggi daripada ${nb} (${angka(b.MAP, 3)}), jadi situs memakai ${na}.` +
      (pop ? ` Keduanya ${Math.min(a.MAP, b.MAP) > 2 * pop.MAP ? "jauh " : ""}di atas Popularitas (${angka(pop.MAP, 3)}).` : ""));
  }
  if (cb3 && uk) p(cb3.MAP > Math.max(uk.MAP, ik ? ik.MAP : 0)
    ? `Sebagai pembanding, Content-Based dari coffee shop yang dinilai Cocok mendapat MAP ${angka(cb3.MAP, 3)}, sedikit di atas Collaborative Filtering. Data ini sangat jarang: kebanyakan pengulas hanya mengulas 1 atau 2 coffee shop, sehingga tetangga yang bisa ditemukan sedikit.`
    : `Sebagai pembanding, Content-Based dari coffee shop yang dinilai Cocok hanya mendapat MAP ${angka(cb3.MAP, 3)}, jadi di tahap ini perilaku orang lain lebih membantu daripada isi ulasan.`);
  p(`Angka Tahap 3 lebih kecil daripada Tahap 1 karena setiap orang rata-rata hanya punya satu atau dua coffee shop relevan yang disembunyikan, di antara ${angka(meta.jumlah_cafe || 287)} pilihan.` +
    (uk ? ` Dengan HR@10 ${angka(uk["HR@10"], 3)}, sekitar ${Math.round(uk["HR@10"] * 10)} dari 10 orang menemukan coffee shop yang ia sukai di 10 rekomendasi teratas.` : ""));
  const st = ev.sign_test_pengguna;
  if (st && st.length) {
    const nm = (x) => x.replace(/ \((user|item)-based\)/, "");
    const unggul = st.filter((r) => r["pengguna lebih baik"] > r["pengguna lebih buruk"]);
    const kalah = st.filter((r) => r["pengguna lebih baik"] <= r["pengguna lebih buruk"]);
    const daftar = (rs) => rs.map((r) => `${nm(r.pembanding)} (${angka(r["pengguna lebih baik"])} lawan ${angka(r["pengguna lebih buruk"])} orang)`).join(", ");
    if (unggul.length) p(`Menurut sign test, ${nm(t3.dipakai)} memberi hasil lebih baik untuk lebih banyak orang dibanding ${daftar(unggul)}.`);
    if (kalah.length) p(`Dibanding ${daftar(kalah)}, ${nm(t3.dipakai)} lebih sering kalah per orang walaupun rata-ratanya bisa berbeda.`);
  }
  if (e2e) {
    const lanjut = e2e.nilai[e2e.model[0]], cf = e2eDipakai && e2e.nilai[e2eDipakai];
    if (lanjut && cf) p(`Pada simulasi alur lengkap, daftar dari penilaian (${e2eDipakai.split(" ")[0]}) mendapat P@10 ${angka(cf["P@10"], 3)}, sedangkan tetap memakai Content-Based tanpa memakai penilaian mendapat ${angka(lanjut["P@10"], 3)}.` +
      (cf["P@10"] > lanjut["P@10"] ? " Artinya, penilaian Cocok/Tidak membuat daftar berikutnya lebih tepat." : " Simulasi ini menilai relevansi dari label konten (WiFi, menu), jadi cenderung menguntungkan Content-Based."));
  }
})();