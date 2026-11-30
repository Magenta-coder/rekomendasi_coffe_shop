(function () {
  "use strict";
  const PER_HALAMAN = 10;
  const $ = (s) => document.querySelector(s);
  const el = (tag, attr, teks) => {
    const e = document.createElement(tag);
    if (attr) for (const k in attr) if (attr[k] != null) e.setAttribute(k, attr[k]);
    if (teks != null) e.textContent = teks;
    return e;
  };
  const angka = (x, d = 0) => Number(x).toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });
  const fmtJarak = (km) => (km < 1 ? angka(Math.round(km * 100) * 10) + " m" : angka(km, 1) + " km");
  const NAMA_JENIS = { coffee: "kopi", tea: "teh", nusantara: "nusantara", milk: "susu", dessert: "dessert", "non-coffee": "non-kopi", western: "western", japanese: "jepang" };
  const jenisLabel = (j) => NAMA_JENIS[j] || j;
  const kurangGerak = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  const simpan = {
    baca(k) { try { return JSON.parse(localStorage.getItem(k) || "[]"); } catch (e) { return []; } },
    tulis(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  };
  const K_FAV = "ngopi-jogja-fav", K_NILAI = "ngopi-jogja-nilai";

  let M = null, peta = null, lapisan = null, pin = new Map();
  const FILTER_KOSONG = () => ({ wifi: false, wfa: false, jenis: [], minRating: 0, radiusKm: 0 });
  const state = { kueri: "", favorit: [], lokasi: null, urut: "cocok", halaman: 1,
    nilai: [], nilaiDipakai: [], perubahan: 0, filter: FILTER_KOSONG() };

  // ---------- memuat data (keadaan: memuat → siap / gagal) ----------
  function gagalMuat(pesan) {
    $("#infoData").textContent = "Data belum termuat";
    $(".hasil").setAttribute("aria-busy", "false");
    $("#judulHasil").textContent = "Data coffee shop tidak bisa dimuat";
    $("#penjelasan").textContent = pesan;
    const ol = $("#daftar"); ol.innerHTML = "";
    const li = el("li", { class: "kosong" });
    const b = el("button", { type: "button", class: "tombol" }, "Muat ulang halaman");
    b.addEventListener("click", () => location.reload());
    li.append(b); ol.append(li);
  }

  const sumber = window.DATA_CAFE
    ? Promise.resolve(window.DATA_CAFE)
    : fetch("data/cafe.json").then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });

  sumber.then((data) => {
    M = Rekom.buatModel(data);
    state.favorit = simpan.baca(K_FAV).filter((id) => Number.isInteger(id) && id >= 0 && id < M.cafe.length);
    state.nilai = simpan.baca(K_NILAI).filter((x) => x && x.id >= 0 && x.id < M.cafe.length && (x.v === 1 || x.v === -1));
    state.nilaiDipakai = state.nilai.slice();
    $("#infoData").textContent = `${angka(M.cafe.length)} coffee shop di Yogyakarta dan Bantul`;
    ["#kueri", "#btnCari", "#cariFav"].forEach((s) => { $(s).disabled = false; });
    const q = new URLSearchParams(location.search).get("q");
    if (q) { $("#kueri").value = q; state.kueri = q; }
    buatChipJenis();
    siapkanPeta();
    renderFav(); renderPanelNilai();
    render();
  }).catch((e) => gagalMuat(`Pastikan file data/cafe.js ada di folder data, sejajar dengan index.html (${e.message}).`));

  // ---------- pencarian & filter ----------
  function ubah(fn) { fn(); terapkanNilai(); state.halaman = 1; render(); }

  function cari(q) {
    ubah(() => { state.kueri = q.trim(); });
    document.querySelectorAll("#contoh button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.q === state.kueri)));
    try {
      const u = new URL(location.href);
      if (state.kueri) u.searchParams.set("q", state.kueri); else u.searchParams.delete("q");
      history.replaceState(null, "", u);
    } catch (e) { /* dibuka dari file */ }
  }
  $("#formCari").addEventListener("submit", (e) => { e.preventDefault(); if (M) cari($("#kueri").value); });
  $("#kueri").addEventListener("search", () => { if (M && !$("#kueri").value) cari(""); });   // tombol × di kolom pencarian
  $("#contoh").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-q]");
    if (b && M) { $("#kueri").value = b.dataset.q; cari(b.dataset.q); }
  });

  function buatChipJenis() {
    const box = $("#fJenis");
    for (const j of M.jenis) {
      const b = el("button", { type: "button", class: "jenis", "aria-pressed": "false", "data-j": j }, jenisLabel(j));
      b.addEventListener("click", () => {
        const aktif = b.getAttribute("aria-pressed") !== "true";
        b.setAttribute("aria-pressed", String(aktif));
        ubah(() => { state.filter.jenis = aktif ? [...state.filter.jenis, j] : state.filter.jenis.filter((x) => x !== j); });
      });
      box.append(b);
    }
  }
  $("#fWifi").addEventListener("change", (e) => ubah(() => { state.filter.wifi = e.target.checked; }));
  $("#fWfa").addEventListener("change", (e) => ubah(() => { state.filter.wfa = e.target.checked; }));
  $("#fRating").addEventListener("change", (e) => ubah(() => { state.filter.minRating = parseFloat(e.target.value); }));
  $("#fRadius").addEventListener("change", (e) => ubah(() => { state.filter.radiusKm = parseFloat(e.target.value); }));
  $("#fUrut").addEventListener("change", (e) => ubah(() => { state.urut = e.target.value; }));

  const jumlahFilter = () => { const f = state.filter; return (f.wifi ? 1 : 0) + (f.wfa ? 1 : 0) + f.jenis.length + (f.minRating ? 1 : 0) + (f.radiusKm ? 1 : 0); };
  function hapusFilter() {
    ubah(() => { state.filter = FILTER_KOSONG(); });
    $("#fWifi").checked = false; $("#fWfa").checked = false; $("#fRating").value = "0"; $("#fRadius").value = "0";
    document.querySelectorAll("#fJenis button").forEach((b) => b.setAttribute("aria-pressed", "false"));
  }
  $("#btnResetFilter").addEventListener("click", hapusFilter);

  // filter bisa dilipat di layar kecil
  $("#btnFilter").addEventListener("click", () => {
    const buka = $("#btnFilter").getAttribute("aria-expanded") !== "true";
    $("#btnFilter").setAttribute("aria-expanded", String(buka));
    $("#saring").toggleAttribute("data-terbuka", buka);
  });

  // label filter aktif: bisa dihapus satu per satu
  function renderFilterAktif() {
    const box = $("#filterAktif"), f = state.filter;
    const item = [];
    if (f.wifi) item.push(["WiFi", () => { f.wifi = false; $("#fWifi").checked = false; }]);
    if (f.wfa) item.push(["Bisa kerja (WFA)", () => { f.wfa = false; $("#fWfa").checked = false; }]);
    f.jenis.forEach((j) => item.push([`Menu ${jenisLabel(j)}`, () => {
      f.jenis = f.jenis.filter((x) => x !== j);
      const b = document.querySelector(`#fJenis button[data-j="${j}"]`); if (b) b.setAttribute("aria-pressed", "false");
    }]));
    if (f.minRating) item.push([`Rating ${angka(f.minRating, 1)}+`, () => { f.minRating = 0; $("#fRating").value = "0"; }]);
    if (f.radiusKm) item.push([`Dalam ${f.radiusKm} km`, () => { f.radiusKm = 0; $("#fRadius").value = "0"; }]);
    box.innerHTML = "";
    box.hidden = item.length === 0;
    for (const [label, hapus] of item) {
      const b = el("button", { type: "button", class: "chip", "aria-label": `Hapus filter ${label}` });
      b.append(label, el("span", { "aria-hidden": "true" }, " ×"));
      b.addEventListener("click", () => ubah(hapus));
      box.append(b);
    }
    if (item.length > 1) {
      const b = el("button", { type: "button", class: "tautan" }, "Hapus semua");
      b.addEventListener("click", hapusFilter); box.append(b);
    }
    const n = jumlahFilter();
    $("#btnFilter").textContent = n ? `Filter (${n})` : "Filter";
  }

  $("#btnLihatFav").addEventListener("click", () => { $("#kueri").value = ""; cari(""); $("#judulHasil").scrollIntoView({ behavior: kurangGerak() ? "auto" : "smooth" }); });

  // ---------- lokasi (izin bisa ditolak) ----------
  $("#btnLokasi").addEventListener("click", () => {
    const pesan = $("#pesanLokasi"), btn = $("#btnLokasi");
    if (!navigator.geolocation) { pesan.textContent = "Browser ini tidak mendukung lokasi."; return; }
    if (location.protocol === "file:") { pesan.textContent = "Lokasi hanya bisa dipakai setelah situs online (Vercel) atau dibuka lewat localhost."; return; }
    btn.disabled = true; pesan.textContent = "Mencari lokasimu…";
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        btn.disabled = false;
        const lok = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const terdekat = Math.min(...M.cafe.map((c) => M.jarakKm(lok.lat, lok.lng, c.lat, c.lng)));
        pesan.textContent = terdekat > 30
          ? `Lokasimu sekitar ${angka(terdekat)} km dari coffee shop terdekat di data ini, jadi filter jarak bisa mengosongkan hasil.`
          : "Jarak dihitung dari lokasimu. Lokasimu tidak dikirim ke mana pun.";
        $("#wrapRadius").hidden = false; $("#wrapUrut").hidden = false;
        btn.textContent = "Perbarui lokasi";
        ubah(() => { state.lokasi = lok; });
      },
      (err) => {
        btn.disabled = false;
        pesan.textContent = err.code === 1
          ? "Izin lokasi ditolak. Izinkan lokasi untuk situs ini di pengaturan browser, lalu tekan tombol lagi."
          : "Lokasi tidak bisa didapat. Tunggu sebentar, lalu tekan tombol lagi.";
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  });

  // ---------- favorit ----------
  const cariFav = $("#cariFav"), saran = $("#saranFav");
  cariFav.addEventListener("input", () => {
    saran.innerHTML = "";
    if (!M) return;
    const hasil = M.cari(cariFav.value).filter((c) => !state.favorit.includes(c.id));
    for (const c of hasil) {
      const li = el("li");
      const b = el("button", { type: "button", role: "option" }, c.nama);
      b.addEventListener("click", () => { tambahFav(c.id); cariFav.value = ""; saran.innerHTML = ""; $("#saranKosong").hidden = true; cariFav.focus(); });
      li.append(b); saran.append(li);
    }
    $("#saranKosong").hidden = !(cariFav.value.trim().length >= 2 && hasil.length === 0);
    cariFav.setAttribute("aria-expanded", String(hasil.length > 0));
  });
  cariFav.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); const b = saran.querySelector("button"); if (b) b.click(); }
    if (e.key === "Escape") { saran.innerHTML = ""; cariFav.setAttribute("aria-expanded", "false"); }
  });
  function umumkan(teks) {
    const s = $("#statusSimpan"); s.textContent = teks;
    clearTimeout(umumkan.t); umumkan.t = setTimeout(() => { s.textContent = ""; }, 4000);
  }
  function tambahFav(id) {
    if (!state.favorit.includes(id)) state.favorit.push(id);
    const ok = simpan.tulis(K_FAV, state.favorit);
    umumkan(ok ? `${M.cafe[id].nama} disimpan ke favorit.` : `${M.cafe[id].nama} ditambahkan, tetapi browser ini tidak mengizinkan penyimpanan, jadi akan hilang saat halaman ditutup.`);
    renderFav(); ubah(() => {});
  }
  function hapusFav(id) {
    state.favorit = state.favorit.filter((x) => x !== id);
    simpan.tulis(K_FAV, state.favorit);
    umumkan(`${M.cafe[id].nama} dihapus dari favorit.`);
    renderFav(); ubah(() => {});
  }
  function renderFav() {
    const ul = $("#daftarFav"); ul.innerHTML = "";
    for (const id of state.favorit) {
      const li = el("li");
      li.append(el("span", null, M.cafe[id].nama));
      const b = el("button", { type: "button", "aria-label": `Hapus ${M.cafe[id].nama} dari favorit` }, "Hapus");
      b.addEventListener("click", () => hapusFav(id));
      li.append(b); ul.append(li);
    }
  }

  // ---------- penilaian relevansi ----------
  const konteks = () => M.bersihkan(state.kueri);
  function nilaiDi(id) { const q = konteks(); const x = state.nilai.find((y) => y.id === id && y.q === q); return x ? x.v : 0; }
  function beriNilai(id, v) {
    const q = konteks(), lama = nilaiDi(id);
    state.nilai = state.nilai.filter((y) => !(y.id === id && y.q === q));
    if (lama !== v) state.nilai.push({ q, id, v, t: Date.now() });
    simpan.tulis(K_NILAI, state.nilai);
    state.perubahan += 1;
    renderBarNilai(); renderPanelNilai();
  }
  function terapkanNilai() { state.nilaiDipakai = state.nilai.slice(); state.perubahan = 0; renderBarNilai(); }
  function renderBarNilai() {
    $("#barNilai").hidden = state.perubahan === 0;
    $("#teksBarNilai").textContent = `${state.perubahan} penilaian baru tersimpan. Daftar di bawah belum memakainya.`;
  }
  function renderPanelNilai() {
    const c = state.nilai.filter((x) => x.v > 0).length, t = state.nilai.length - c;
    $("#panelNilai").hidden = state.nilai.length === 0;
    $("#ringkasNilai").textContent = `${c} cafe kamu nilai cocok, ${t} tidak cocok.`;
  }
  $("#btnPerbarui").addEventListener("click", () => {
    terapkanNilai(); state.halaman = 1; render();
    $("#judulHasil").scrollIntoView({ behavior: kurangGerak() ? "auto" : "smooth" });
  });
  $("#btnHapusNilai").addEventListener("click", () => {
    state.nilai = []; simpan.tulis(K_NILAI, []); renderPanelNilai(); ubah(() => {});
  });

  // ---------- peta ----------
  function siapkanPeta() {
    if (typeof L === "undefined") {          // CDN peta gagal dimuat (misalnya offline)
      $("#peta").hidden = true;
      $("#petaKet").textContent = "Peta tidak bisa dimuat. Periksa koneksi internet; daftar tetap bisa dipakai.";
      return;
    }
    const n = M.cafe.length;
    peta = L.map($("#peta"), { scrollWheelZoom: false })
      .setView([M.cafe.reduce((a, c) => a + c.lat, 0) / n, M.cafe.reduce((a, c) => a + c.lng, 0) / n], 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(peta);
    lapisan = L.layerGroup().addTo(peta);
  }
  function renderPeta(item) {
    if (!peta) return;
    lapisan.clearLayers(); pin = new Map();
    const batas = [];
    for (const { h, no } of item) {
      const c = M.cafe[h.id];
      const ikon = L.divIcon({ className: "", html: `<div class="pin${no <= 3 ? " top" : ""}" data-id="${h.id}">${no}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
      const m = L.marker([c.lat, c.lng], { icon: ikon, title: `${no}. ${c.nama}`, keyboard: false }).addTo(lapisan);
      m.bindPopup(`<b>${no}. ${c.nama.replace(/</g, "&lt;")}</b><br>★ ${angka(c.rating, 1)}${h.jarak != null ? ", " + fmtJarak(h.jarak) : ""}`);
      m.on("click", () => bukaBaris(h.id));
      pin.set(h.id, m); batas.push([c.lat, c.lng]);
    }
    if (state.lokasi) {
      L.marker([state.lokasi.lat, state.lokasi.lng], { icon: L.divIcon({ className: "", html: '<div class="pin-saya"></div>', iconSize: [14, 14] }), title: "Lokasimu" }).addTo(lapisan);
      batas.push([state.lokasi.lat, state.lokasi.lng]);
    }
    if (batas.length) peta.fitBounds(batas, { padding: [28, 28], maxZoom: 15 });
  }
  function sorotPin(id) {
    document.querySelectorAll(".pin.aktif").forEach((p) => p.classList.remove("aktif"));
    const p = document.querySelector(`.pin[data-id="${id}"]`);
    if (p) p.classList.add("aktif");
    const m = pin.get(id);
    if (m && peta) { peta.panTo(m.getLatLng(), { animate: !kurangGerak() }); m.openPopup(); }
  }

  // ---------- daftar hasil ----------
  function render() {
    if (!M) return;
    $(".hasil").setAttribute("aria-busy", "false");
    $("#btnResetFilter").disabled = jumlahFilter() === 0;
    $("#btnResetFilter").textContent = jumlahFilter() ? `Hapus filter (${jumlahFilter()})` : "Hapus filter";
    renderFilterAktif();
    $("#petunjukFav").hidden = !(state.kueri && state.favorit.length);

    const r = M.rekomendasi({ kueri: state.kueri, favorit: state.favorit, filter: state.filter,
      lokasi: state.lokasi, urut: state.urut, nilai: state.nilaiDipakai });
    const nf = state.favorit.length, ub = r.umpanBalik;
    let judul = "Paling disukai", jelas = "Diurutkan dari rating yang memperhitungkan jumlah ulasan. Tulis kebutuhanmu di atas atau tambahkan cafe favorit.";
    if (state.kueri) { judul = `Hasil untuk “${state.kueri}”`; jelas = "Diurutkan dari ulasan yang paling banyak membahas kata-katamu."; }
    else if (nf || (ub && ub.cocok)) { judul = "Mirip dengan seleramu"; jelas = `Berdasarkan ${nf ? nf + " cafe favorit" : ""}${nf && ub.cocok ? " dan " : ""}${ub.cocok ? ub.cocok + " cafe yang kamu nilai cocok" : ""}.`; }
    if (state.urut === "jarak" && state.lokasi) jelas += " Diurutkan dari yang terdekat.";
    if (state.kueri && ub && (ub.cocok || ub.tidak)) {
      jelas += ` Memakai ${ub.cocok} penilaian cocok dari pencarian serupa.`;
      if (ub.ekspansi.length) jelas += ` Kata tambahan: ${ub.ekspansi.slice(0, 5).join(", ")}.`;
    }
    if (ub && ub.disembunyikan) jelas += ` ${ub.disembunyikan} cafe yang kamu nilai tidak cocok disembunyikan.`;
    $("#judulHasil").textContent = judul;
    $("#penjelasan").textContent = jelas;
    konteksAlasan = { kata: state.kueri ? M.token(state.kueri).idsUnik : [], fav: state.kueri ? [] : state.favorit.slice() };

    const ol = $("#daftar"); ol.innerHTML = "";
    const total = r.daftar.length;
    if (r.kueriKosong || total === 0) { renderKosong(r.kueriKosong); $("#halaman").innerHTML = ""; renderPeta([]); return; }
    const jumlahHal = Math.ceil(total / PER_HALAMAN);
    state.halaman = Math.min(Math.max(1, state.halaman), jumlahHal);
    const mulai = (state.halaman - 1) * PER_HALAMAN;
    const item = r.daftar.slice(mulai, mulai + PER_HALAMAN).map((h, k) => ({ h, no: mulai + k + 1 }));
    ol.setAttribute("start", String(mulai + 1));
    for (const it of item) ol.append(baris(it.h, it.no));
    renderHalaman(total, jumlahHal, mulai, item.length);
    renderPeta(item);
  }

  // keadaan kosong: jelaskan penyebab dan beri jalan keluar
  function renderKosong(kueriTakDikenal) {
    const li = el("li", { class: "kosong" });
    const aksi = el("div", { class: "aksi-kosong" });
    if (kueriTakDikenal) {
      li.append(el("p", null, `Tidak ada ulasan yang memuat kata-kata “${state.kueri}”. Coba kata lain, misalnya “wifi”, “sawah”, atau “murah”.`));
      const b = el("button", { type: "button", class: "tombol" }, "Hapus kalimat pencarian");
      b.addEventListener("click", () => { $("#kueri").value = ""; cari(""); });
      aksi.append(b);
    } else {
      li.append(el("p", null, "Tidak ada coffee shop yang memenuhi semua filter."));
      if (jumlahFilter()) {
        const b = el("button", { type: "button", class: "tombol" }, `Hapus filter (${jumlahFilter()})`);
        b.addEventListener("click", hapusFilter); aksi.append(b);
      }
      if (state.kueri) {
        const b = el("button", { type: "button", class: "tombol garis" }, "Hapus kalimat pencarian");
        b.addEventListener("click", () => { $("#kueri").value = ""; cari(""); }); aksi.append(b);
      }
    }
    li.append(aksi);
    $("#daftar").append(li);
  }

  function renderHalaman(total, jumlahHal, mulai, n) {
    const nav = $("#halaman"); nav.innerHTML = "";
    nav.append(el("p", { class: "halaman-info" }, `${angka(mulai + 1)}–${angka(mulai + n)} dari ${angka(total)} coffee shop`));
    if (jumlahHal <= 1) return;
    const box = el("div", { class: "halaman-tombol" });
    const ke = (p) => () => {
      state.halaman = p; render();
      if ($("#judulHasil").getBoundingClientRect().top < 0) $("#judulHasil").scrollIntoView({ behavior: kurangGerak() ? "auto" : "smooth" });
      const pertama = document.querySelector(".judul-cafe"); if (pertama) pertama.focus({ preventScroll: true });
    };
    const tombol = (isi, p, o = {}) => {
      const b = el("button", { type: "button", class: o.teks ? "teks" : null, "aria-label": o.aria || null,
        "aria-current": !o.teks && p === state.halaman ? "page" : null });
      if (Array.isArray(isi)) b.append(...isi); else b.textContent = isi;
      if (o.mati) b.disabled = true; else b.addEventListener("click", ke(p));
      return b;
    };
    box.append(tombol(["‹ ", el("span", { class: "lbl" }, "Sebelumnya")], state.halaman - 1, { teks: true, mati: state.halaman === 1, aria: "Halaman sebelumnya" }));
    const tampil = [...new Set([1, jumlahHal, state.halaman - 1, state.halaman, state.halaman + 1])].filter((p) => p >= 1 && p <= jumlahHal).sort((a, b) => a - b);
    let sebelum = 0;
    for (const p of tampil) {
      if (p - sebelum > 1) box.append(el("span", { "aria-hidden": "true" }, "…"));
      box.append(tombol(String(p), p, { aria: `Halaman ${p}` }));
      sebelum = p;
    }
    box.append(tombol([el("span", { class: "lbl" }, "Berikutnya"), " ›"], state.halaman + 1, { teks: true, mati: state.halaman === jumlahHal, aria: "Halaman berikutnya" }));
    nav.append(box);
  }

  // alasan singkat kenapa cafe muncul (dari data yang benar-benar dipakai model)
  let konteksAlasan = { kata: [], fav: [] };
  const tfCache = new Map();
  const tfDari = (id) => { if (!tfCache.has(id)) tfCache.set(id, new Map(M.cafe[id].tf)); return tfCache.get(id); };
  function alasan(id) {
    if (konteksAlasan.kata.length) {
      const tf = tfDari(id), vocab = window.DATA_CAFE ? window.DATA_CAFE.vocab : null;
      if (!vocab) return "";
      const kena = konteksAlasan.kata.filter((t) => tf.has(t)).map((t) => [vocab[t], tf.get(t)]).sort((a, b) => b[1] - a[1]).slice(0, 3);
      return kena.length ? "Ulasan menyebut " + kena.map(([w, x]) => `“${w}” ${x}×`).join(", ") : "";
    }
    if (konteksAlasan.fav.length) {
      let terbaik = null, nilai = 0;
      for (const f of konteksAlasan.fav) {
        const cb = M.cafe[f].mirip_cb.find(([j]) => j === id), gr = M.cafe[f].mirip_graf.find(([j]) => j === id);
        const v = (cb ? cb[1] : 0) + (gr ? gr[1] : 0);
        if (v > nilai) { nilai = v; terbaik = f; }
      }
      return terbaik != null ? `Mirip dengan ${M.cafe[terbaik].nama}` : "";
    }
    return "";
  }

  function baris(h, no) {
    const c = M.cafe[h.id];
    const li = $("#tplBaris").content.firstElementChild.cloneNode(true);
    li.dataset.id = h.id;
    li.querySelector(".nomor").textContent = no;
    const judul = li.querySelector(".judul-cafe");
    judul.textContent = c.nama;
    judul.setAttribute("aria-label", `${no}. ${c.nama}, tampilkan detail`);
    judul.addEventListener("click", () => toggle(li, h.id));
    const sub = li.querySelector(".sub");
    sub.append(c.jenis.length ? c.jenis.map(jenisLabel).join(", ") : "menu belum tercatat");
    const fas = [c.wifi && "WiFi", c.wfa && "bisa kerja"].filter(Boolean);
    if (fas.length) { sub.append(". "); sub.append(el("span", { class: "fas" }, fas.join(", "))); }
    if (h.jarak != null) { sub.append(". "); sub.append(el("span", { class: "jarak" }, fmtJarak(h.jarak))); }
    if (state.favorit.includes(h.id)) { sub.append(". "); sub.append(el("span", { class: "fas" }, "favoritmu")); }

    li.querySelector(".alasan").textContent = alasan(h.id);
    const grup = li.querySelector(".nilai");
    grup.setAttribute("aria-label", state.kueri ? `Apakah ${c.nama} cocok dengan pencarianmu?` : `Apakah ${c.nama} cocok untukmu?`);
    grup.title = state.kueri ? "Cocok dengan pencarianmu?" : "Cocok untukmu?";
    const segarkan = () => grup.querySelectorAll(".btn-nilai").forEach((b) => b.setAttribute("aria-pressed", String(nilaiDi(h.id) === Number(b.dataset.v))));
    grup.querySelectorAll(".btn-nilai").forEach((b) => b.addEventListener("click", () => { beriNilai(h.id, Number(b.dataset.v)); segarkan(); }));
    segarkan();
    li.querySelector(".bintang").textContent = angka(c.rating, 1);
    li.querySelector(".ulasan").textContent = angka(c.ulasan) + " ulasan";
    return li;
  }

  function toggle(li, id, paksa) {
    const rinci = li.querySelector(".rinci");
    const buka = paksa || rinci.hidden;
    document.querySelectorAll(".baris[data-buka]").forEach((b) => {
      b.removeAttribute("data-buka"); b.querySelector(".rinci").hidden = true; b.querySelector(".judul-cafe").setAttribute("aria-expanded", "false");
    });
    if (buka) {
      isiRinci(rinci, id);
      rinci.hidden = false; li.setAttribute("data-buka", ""); li.querySelector(".judul-cafe").setAttribute("aria-expanded", "true");
      sorotPin(id);
    }
  }
  function bukaBaris(id) {
    const li = document.querySelector(`.baris[data-id="${id}"]`);
    if (!li) return;
    toggle(li, id, true);
    li.scrollIntoView({ behavior: kurangGerak() ? "auto" : "smooth", block: "nearest" });
  }

  function isiRinci(box, id, asal) {
    const c = M.cafe[id];
    box.innerHTML = "";
    if (asal != null && asal !== id) {
      const atas = el("div", { class: "aksi" });
      atas.append(el("h3", { class: "judul-lain" }, c.nama));
      const kb = el("button", { type: "button", class: "tautan" }, "Kembali ke " + M.cafe[asal].nama);
      kb.addEventListener("click", () => isiRinci(box, asal));
      atas.append(kb); box.append(atas);
    }
    const blok = (judul, isi, lebar) => { const d = el("div"); if (lebar) d.style.gridColumn = "1 / -1"; d.append(el("h3", null, judul), isi); box.append(d); };

    const info = el("div");
    info.append(el("p", null, c.alamat));
    if (state.lokasi) info.append(el("p", { class: "kecil" }, fmtJarak(M.jarakKm(state.lokasi.lat, state.lokasi.lng, c.lat, c.lng)) + " dari lokasimu."));
    blok("Alamat", info);

    const mirip = M.mirip(id, "cb", 4);
    if (mirip.length) {
      const ul = el("ul");
      for (const m of mirip) {
        const li = el("li");
        const b = el("button", { type: "button", class: "tautan" }, M.cafe[m.id].nama);
        b.addEventListener("click", () => isiRinci(box, m.id, asal != null ? asal : id));
        li.append(b); ul.append(li);
      }
      blok("Coffee shop serupa", ul);
    }

    if (c.cuplikan && c.cuplikan.length) {
      const ul = el("ul", { class: "kutipan" });
      c.cuplikan.forEach((x) => { const li = el("li"); li.append(el("span", null, "★" + x.r), x.t); ul.append(li); });
      blok("Kata pengulas", ul, true);
    } else {
      blok("Kata pengulas", el("p", { class: "kecil" }, "Belum ada ulasan bertulisan untuk coffee shop ini."), true);
    }

    const aksi = el("div", { class: "aksi" });
    const fav = state.favorit.includes(id);
    const bf = el("button", { type: "button", class: "tombol" }, fav ? "Hapus dari favorit" : "Simpan ke favorit");
    bf.addEventListener("click", () => (fav ? hapusFav(id) : tambahFav(id)));
    aksi.append(bf);
    const url = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(c.nama + " " + c.kode);
    aksi.append(el("a", { class: "tombol garis", href: url, target: "_blank", rel: "noopener" }, "Buka di Google Maps"));
    box.append(aksi);
  }

  // ---------- evaluasi (hanya metrik dari materi) ----------
  function tabelEval(t, model, nilai, metrik, sorot) {
    const terbaik = {};
    metrik.forEach((k) => { terbaik[k] = Math.max(...model.map((m) => nilai[m][k])); });
    const tr = el("tr"); tr.append(el("th", { scope: "col" }, "Model"));
    metrik.forEach((k) => tr.append(el("th", { scope: "col" }, k)));
    const thead = el("thead"); thead.append(tr); t.append(thead);
    const tb = el("tbody");
    for (const m of model) {
      const r = el("tr", { class: m === sorot ? "sorot" : null });
      const th = el("th", { scope: "row" }, m);
      if (m === sorot) th.append(el("span", { class: "dipakai" }, "dipakai situs"));
      r.append(th);
      metrik.forEach((k) => r.append(el("td", { class: nilai[m][k] === terbaik[k] ? "terbaik" : null }, angka(nilai[m][k], 3))));
      tb.append(r);
    }
    t.append(tb);
  }
  function renderEvaluasi() {
    const ev = M.evaluasi, meta = M.meta;
    if (!ev || !ev.rekomendasi || !ev.pencarian) { document.querySelectorAll("#metode h4, #metode .gulir").forEach((x) => { x.hidden = true; }); return; }
    const rek = ev.rekomendasi, car = ev.pencarian;
    tabelEval($("#tabelRek"), rek.model, rek.nilai, ["MAP", "P@10", "R@10", "F1@10", "NDCG@10", "HR@10"], "Hybrid-web");
    tabelEval($("#tabelCari"), car.model, car.nilai, ["MAP", "MRR", "P@10", "R@10", "F1@10", "NDCG@10"], ev.retriever);
    if (ev.umpan_balik) {
      const v = Object.keys(ev.umpan_balik);
      const dipakai = meta.umpan_balik && meta.umpan_balik.gamma > 0 ? "+ RM3 + Rocchio negatif" : "+ RM3 (cocok)";
      tabelEval($("#tabelUB"), v, ev.umpan_balik, ["MAP", "P@10", "R@10"], dipakai);
    }
    const bw = meta.bobot_web;
    if (bw) $("#bobotWeb").textContent = `Graph RWR ${Math.round(bw.graf * 100)}%, Content-Based ${Math.round(bw.cb * 100)}%, dan Item-KNN ${Math.round(bw.cf * 100)}%`;
    if (ev.perplexity) $("#ketPerplexity").textContent = `Hasil: add-one ${angka(ev.perplexity.laplace)}, Jelinek-Mercer terbaik ${angka(ev.perplexity.jm_terbaik)}`;
    $("#ketEval").textContent = "Angka tebal adalah yang terbaik di kolomnya. Baris berwarna adalah model yang dipakai situs ini.";
    const hy = rek.nilai["Hybrid-web"], pop = rek.nilai["Popularitas"], qa = car.nilai[ev.retriever], vsm = car.nilai["VSM tf-idf (lnc.ltn)"];
    if (hy && pop && qa && vsm) {
      $("#ringkasHasil").textContent = `Ringkasnya: rekomendasi Hybrid-web (MAP ${angka(hy.MAP, 3)}) sekitar ${Math.round(hy.MAP / pop.MAP)}× lebih baik daripada sekadar memilih cafe terpopuler (${angka(pop.MAP, 3)}). ` +
        `Untuk pencarian, ${ev.retriever} (MAP ${angka(qa.MAP, 3)}) mengalahkan VSM tf-idf (${angka(vsm.MAP, 3)}). ` +
        `Angka rekomendasi terlihat kecil karena setiap orang rata-rata hanya punya satu cafe "benar" di antara 287 pilihan; tebakan acak hanya mendapat sekitar 0,02.`;
    }
  }
})();
