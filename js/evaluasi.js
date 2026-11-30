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
  if (!data || !data.evaluasi || !data.evaluasi.rekomendasi) {
    $("#ketEval").textContent = "Hasil pengujian tidak bisa dimuat. Pastikan file data/cafe.js ada di folder data, lalu muat ulang halaman ini.";
    $("#isiHasil").hidden = true;
    return;
  }
  const ev = data.evaluasi, meta = data.meta || {};

  function tabel(t, model, nilai, metrik, dipakai) {
    const terbaik = {};
    metrik.forEach((k) => { terbaik[k] = Math.max(...model.map((m) => nilai[m][k])); });
    const tr = el("tr");
    tr.append(el("th", { scope: "col" }, "Model"));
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

  const rek = ev.rekomendasi, car = ev.pencarian;
  tabel($("#tabelRek"), rek.model, rek.nilai, ["MAP", "P@10", "R@10", "F1@10", "NDCG@10", "HR@10"], "Hybrid-web");
  tabel($("#tabelCari"), car.model, car.nilai, ["MAP", "MRR", "P@10", "R@10", "F1@10", "NDCG@10"], ev.retriever);
  if (ev.umpan_balik) {
    const varian = Object.keys(ev.umpan_balik);
    const dipakai = meta.umpan_balik && meta.umpan_balik.gamma > 0 ? "+ RM3 + Rocchio negatif" : "+ RM3 (cocok)";
    tabel($("#tabelUB"), varian, ev.umpan_balik, ["MAP", "P@10", "R@10"], dipakai);
  }

  const bw = meta.bobot_web;
  if (bw) $("#bobotWeb").textContent = `Graph RWR (${Math.round(bw.graf * 100)}%), Content-Based (${Math.round(bw.cb * 100)}%), dan Item-KNN (${Math.round(bw.cf * 100)}%)`;
  if (ev.perplexity) $("#ketPerplexity").textContent = `Hasil: add-one ${angka(ev.perplexity.laplace)}, Jelinek-Mercer terbaik ${angka(ev.perplexity.jm_terbaik)}.`;
  $("#ketEval").textContent = "Angka tebal adalah yang terbaik di kolomnya. Baris berwarna adalah model yang dipakai situs ini.";

  // Ringkasan dalam kalimat, dihitung dari angka di tabel
  const box = $("#ringkasHasil");
  const p = (t) => box.append(el("p", null, t));
  const hy = rek.nilai["Hybrid-web"], pop = rek.nilai["Popularitas"], lengkap = rek.nilai["Hybrid (lengkap)"];
  const ql = car.nilai[ev.retriever], vsm = car.nilai["VSM tf-idf (lnc.ltn)"];
  box.append(el("h3", null, "Cara membaca hasil ini"));
  if (hy && pop) p(`Rekomendasi Hybrid-web mendapat MAP ${angka(hy.MAP, 3)}, sekitar ${Math.round(hy.MAP / pop.MAP)} kali lebih baik daripada sekadar memilih coffee shop terpopuler (${angka(pop.MAP, 3)}).` +
    (lengkap ? ` Hybrid (lengkap) sedikit lebih tinggi (${angka(lengkap.MAP, 3)}), tetapi butuh riwayat ulasan pengguna, jadi tidak bisa dipakai di situs.` : ""));
  p("Angka rekomendasi terlihat kecil karena setiap orang rata-rata hanya punya satu coffee shop relevan di antara 287 pilihan. Tebakan acak hanya mendapat MAP sekitar 0,02.");
  if (ql && vsm) p(`Untuk pencarian, ${ev.retriever} mendapat MAP ${angka(ql.MAP, 3)}, lebih baik daripada VSM tf-idf (${angka(vsm.MAP, 3)}). Nilainya lebih besar daripada rekomendasi karena setiap kalimat uji punya banyak coffee shop relevan.`);
  const ub = ev.umpan_balik;
  if (ub && ub["Tanpa umpan balik"] && ub["+ RM3 (cocok)"]) p(`Tombol Cocok menaikkan MAP pencarian dari ${angka(ub["Tanpa umpan balik"].MAP, 3)} menjadi ${angka(ub["+ RM3 (cocok)"].MAP, 3)} pada simulasi.`);
})();