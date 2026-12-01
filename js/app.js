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
  const gulirKe = (e) => e.scrollIntoView({ behavior: kurangGerak() ? "auto" : "smooth" });
  const daftarNama = (ids, sambung = "dan", maks = 2) => {
    const nm = ids.slice(0, maks).map((i) => M.cafe[i].nama);
    return ids.length > maks ? `${nm.join(", ")}, ${sambung} ${ids.length - maks} cafe lain` : nm.join(` ${sambung} `);
  };

  const simpan = {
    baca(k) { try { return JSON.parse(localStorage.getItem(k) || "[]"); } catch (e) { return []; } },
    tulis(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    hapus(k) { try { localStorage.removeItem(k); } catch (e) { /* abaikan */ } },
  };
  const K_NILAI = "ngopi-jogja-nilai", K_FAV_LAMA = "ngopi-jogja-fav";

  let M = null, peta = null, lapisan = null, pin = new Map();
  const FILTER_KOSONG = () => ({ wifi: false, wfa: false, parkir: false, parkirGratis: false, hargaMaks: 0, buka: "",
    jenis: [], minRating: 0, radiusKm: 0 });
  const jamKini = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const jamTampil = (j) => j.replace(":", ".");
  const rupiah = (x) => "Rp" + angka(x);
  function teksHarga(h) {
    if (!h) return null;
    return h.min <= 1 ? `sampai ${rupiah(h.max)}` : `${rupiah(h.min)}–${rupiah(h.max)}`;
  }
  function teksJam(c) {
    if (c.is_24jam === true) return "buka 24 jam";
    if (!c.jam_buka || !c.jam_tutup) return null;
    return `${jamTampil(c.jam_buka)}–${jamTampil(c.jam_tutup)}`;
  }
  const teksRating = (c) => (c.rating == null ? "–" : angka(c.rating, 1));
  // tahap: "cb" = Tahap 1 (Content-Based dari kalimat), "cf" = Tahap 3 (collaborative filtering dari penilaian)
  // nilai: penilaian Tahap 2 [{id, v: 1 | -1, t}]; nilaiDipakai: penilaian yang sudah dipakai daftar saat ini
  const state = { tahap: "cb", kueri: "", lokasi: null, urut: "cocok", halaman: 1,
    nilai: [], nilaiDipakai: [], filter: FILTER_KOSONG() };
  const idCocok = (arr) => arr.filter((x) => x.v > 0).map((x) => x.id);
  const idTidak = (arr) => arr.filter((x) => x.v < 0).map((x) => x.id);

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

  // Penilaian lama (per kalimat) dan favorit lama digabung menjadi satu daftar penilaian
  function bacaNilai(n) {
    const peta = new Map();
    const ok = (id) => Number.isInteger(id) && id >= 0 && id < n;
    for (const id of simpan.baca(K_FAV_LAMA)) if (ok(id)) peta.set(id, { id, v: 1, t: 0 });
    for (const x of simpan.baca(K_NILAI)) {
      if (!x || !ok(x.id) || (x.v !== 1 && x.v !== -1)) continue;
      const lama = peta.get(x.id);
      if (!lama || (x.t || 0) >= lama.t) peta.set(x.id, { id: x.id, v: x.v, t: x.t || 0 });
    }
    simpan.hapus(K_FAV_LAMA);
    return [...peta.values()].sort((a, b) => a.t - b.t);
  }

  const sumber = window.DATA_CAFE
    ? Promise.resolve(window.DATA_CAFE)
    : fetch("data/cafe.json").then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });

  sumber.then((data) => {
    if (!data.vocab || !data.idf || !data.keranjang) throw new Error("format data lama, jalankan ulang notebook");
    M = Rekom.buatModel(data);
    state.nilai = bacaNilai(M.cafe.length);
    simpan.tulis(K_NILAI, state.nilai);
    state.nilaiDipakai = state.nilai.slice();
    $("#infoData").textContent = `${angka(M.cafe.length)} coffee shop di Yogyakarta dan Bantul`;
    ["#kueri", "#btnCari", "#cariFav"].forEach((s) => { $(s).disabled = false; });
    const q = new URLSearchParams(location.search).get("q");
    if (q) { $("#kueri").value = q; state.kueri = q; }
    buatChipJenis();
    siapkanPeta();
    renderPanelNilai();
    render();
  }).catch((e) => gagalMuat(`Pastikan file data/cafe.js dari notebook terbaru ada di folder data, sejajar dengan index.html (${e.message}).`));

  // ---------- Tahap 1: kalimat selera & filter ----------
  function ubah(fn) { fn(); terapkanNilai(); state.halaman = 1; render(); }

  function cari(q) {
    ubah(() => { state.kueri = q.trim(); state.tahap = "cb"; });
    document.querySelectorAll("#contoh button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.q === state.kueri)));
    try {
      const u = new URL(location.href);
      if (state.kueri) u.searchParams.set("q", state.kueri); else u.searchParams.delete("q");
      history.replaceState(null, "", u);
    } catch (e) { /* dibuka dari file */ }
  }
  $("#formCari").addEventListener("submit", (e) => { e.preventDefault(); if (M) cari($("#kueri").value); });
  $("#kueri").addEventListener("search", () => { if (M && !$("#kueri").value) cari(""); });   // tombol × di kolom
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
  $("#fParkir").addEventListener("change", (e) => ubah(() => { state.filter.parkir = e.target.checked; }));
  $("#fParkirGratis").addEventListener("change", (e) => ubah(() => { state.filter.parkirGratis = e.target.checked; }));
  $("#fHarga").addEventListener("change", (e) => ubah(() => { state.filter.hargaMaks = Number(e.target.value); }));
  $("#fBuka").addEventListener("change", (e) => ubah(() => { state.filter.buka = e.target.value; }));
  $("#fRating").addEventListener("change", (e) => ubah(() => { state.filter.minRating = parseFloat(e.target.value); }));
  $("#fRadius").addEventListener("change", (e) => ubah(() => { state.filter.radiusKm = parseFloat(e.target.value); }));
  $("#fUrut").addEventListener("change", (e) => ubah(() => { state.urut = e.target.value; }));

  const jumlahFilter = () => {
    const f = state.filter;
    return [f.wifi, f.wfa, f.parkir, f.parkirGratis, f.hargaMaks, f.buka, f.minRating, f.radiusKm].filter(Boolean).length + f.jenis.length;
  };
  function hapusFilter() {
    ubah(() => { state.filter = FILTER_KOSONG(); });
    ["#fWifi", "#fWfa", "#fParkir", "#fParkirGratis"].forEach((x) => { $(x).checked = false; });
    $("#fRating").value = "0"; $("#fRadius").value = "0"; $("#fHarga").value = "0"; $("#fBuka").value = "";
    document.querySelectorAll("#fJenis button").forEach((b) => b.setAttribute("aria-pressed", "false"));
  }
  $("#btnResetFilter").addEventListener("click", hapusFilter);

  $("#btnFilter").addEventListener("click", () => {
    const buka = $("#btnFilter").getAttribute("aria-expanded") !== "true";
    $("#btnFilter").setAttribute("aria-expanded", String(buka));
    $("#saring").toggleAttribute("data-terbuka", buka);
  });

  function renderFilterAktif() {
    const box = $("#filterAktif"), f = state.filter;
    const item = [];
    if (f.wifi) item.push(["WiFi", () => { f.wifi = false; $("#fWifi").checked = false; }]);
    if (f.wfa) item.push(["Bisa kerja (WFA)", () => { f.wfa = false; $("#fWfa").checked = false; }]);
    if (f.parkir) item.push(["Ada parkir", () => { f.parkir = false; $("#fParkir").checked = false; }]);
    if (f.parkirGratis) item.push(["Parkir gratis", () => { f.parkirGratis = false; $("#fParkirGratis").checked = false; }]);
    if (f.hargaMaks) item.push([`Harga sampai ${rupiah(f.hargaMaks)}`, () => { f.hargaMaks = 0; $("#fHarga").value = "0"; }]);
    if (f.buka) item.push([f.buka === "sekarang" ? `Buka sekarang (${jamTampil(jamKini())})` : `Buka pukul ${jamTampil(f.buka)}`,
      () => { f.buka = ""; $("#fBuka").value = ""; }]);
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

  // ---------- pindah antara Tahap 1 dan Tahap 3 ----------
  function keTahap(t) {
    if (t === "cf" && !idCocok(state.nilai).length) return;
    ubah(() => { state.tahap = t; });
  }
  $("#tabCB").addEventListener("click", () => keTahap("cb"));
  $("#tabCF").addEventListener("click", () => keTahap("cf"));
  $(".tab").addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const ke = state.tahap === "cb" ? "cf" : "cb";
    if (ke === "cf" && $("#tabCF").disabled) return;
    keTahap(ke); $(ke === "cb" ? "#tabCB" : "#tabCF").focus();
  });

  // ---------- Tahap 2: penilaian Cocok / Tidak ----------
  function nilaiDi(id) { const x = state.nilai.find((y) => y.id === id); return x ? x.v : 0; }
  function umumkan(teks) {
    const s = $("#statusSimpan"); s.textContent = teks;
    clearTimeout(umumkan.t); umumkan.t = setTimeout(() => { s.textContent = ""; }, 4000);
  }
  function setNilai(id, v) {
    const lama = nilaiDi(id);
    state.nilai = state.nilai.filter((y) => y.id !== id);
    const baru = lama === v ? 0 : v;                        // tekan tombol yang sama lagi = batal
    if (baru) state.nilai.push({ id, v: baru, t: Date.now() });
    const ok = simpan.tulis(K_NILAI, state.nilai);
    if (!ok) umumkan("Browser ini tidak mengizinkan penyimpanan, jadi penilaian akan hilang saat halaman ditutup.");
    return baru;
  }
  function beriNilai(id, v) {
    setNilai(id, v);
    renderBarNilai(); renderPanelNilai(); renderLangkah();
  }
  function terapkanNilai() {
    state.nilaiDipakai = state.nilai.slice();
    if (state.tahap === "cf" && !idCocok(state.nilai).length) state.tahap = "cb";
    renderBarNilai();
  }
  const sama = (a, b) => a.length === b.length && a.every((x) => b.some((y) => y.id === x.id && y.v === x.v));
  function renderBarNilai() {
    const berubah = !sama(state.nilai, state.nilaiDipakai);
    const nc = idCocok(state.nilai).length;
    const bar = $("#barNilai"), btn = $("#btnPerbarui"), teks = $("#teksBarNilai");
    bar.hidden = false;
    if (state.tahap === "cb" && nc > 0) {
      teks.textContent = `Kamu menilai ${nc} cafe Cocok. Sekarang kami bisa mencari cafe yang disukai orang dengan selera mirip.`;
      btn.textContent = "Lihat rekomendasi dari penilaianmu";
      btn.dataset.aksi = "cf";
    } else if (berubah) {
      teks.textContent = state.tahap === "cf" ? "Penilaianmu berubah. Daftar di bawah belum memakainya." : "Cafe yang kamu nilai Tidak akan disembunyikan.";
      btn.textContent = state.tahap === "cf" ? "Perbarui rekomendasi" : "Perbarui daftar";
      btn.dataset.aksi = "perbarui";
    } else {
      bar.hidden = true;
    }
  }
  $("#btnPerbarui").addEventListener("click", () => {
    if ($("#btnPerbarui").dataset.aksi === "cf") keTahap("cf"); else ubah(() => {});
    gulirKe($("#judulHasil"));
  });

  function renderPanelNilai() {
    const c = idCocok(state.nilai), t = idTidak(state.nilai);
    $("#kosongNilai").hidden = state.nilai.length > 0;
    $("#btnHapusNilai").hidden = state.nilai.length === 0;
    $("#grupCocok").hidden = c.length === 0; $("#grupTidak").hidden = t.length === 0;
    $("#jmlCocok").textContent = `(${c.length})`; $("#jmlTidak").textContent = `(${t.length})`;
    const isi = (ul, ids) => {
      ul.innerHTML = "";
      for (const id of ids.slice().reverse()) {
        const li = el("li");
        li.append(el("span", null, M.cafe[id].nama));
        const b = el("button", { type: "button", "aria-label": `Hapus penilaian ${M.cafe[id].nama}` }, "Hapus");
        b.addEventListener("click", () => { setNilai(id, nilaiDi(id)); umumkan(`Penilaian ${M.cafe[id].nama} dihapus.`); segarkanTombolNilai(); renderPanelNilai(); renderBarNilai(); renderLangkah(); });
        li.append(b); ul.append(li);
      }
    };
    isi($("#daftarCocok"), c); isi($("#daftarTidak"), t);
    const tab = $("#tabCF");
    tab.disabled = c.length === 0;
    tab.textContent = c.length ? `Dari penilaianmu (${c.length} Cocok)` : "Dari penilaianmu";
    $("#ketTabCF").hidden = c.length > 0;
  }
  $("#btnHapusNilai").addEventListener("click", () => {
    state.nilai = []; simpan.tulis(K_NILAI, []);
    umumkan("Semua penilaian dihapus.");
    renderPanelNilai(); ubah(() => { state.tahap = "cb"; });
  });
  function segarkanTombolNilai() {
    document.querySelectorAll(".baris").forEach((li) => {
      const id = Number(li.dataset.id);
      li.querySelectorAll(".btn-nilai").forEach((b) => b.setAttribute("aria-pressed", String(nilaiDi(id) === Number(b.dataset.v))));
    });
  }

  // cafe langganan: langsung ditambahkan sebagai Cocok
  const cariFav = $("#cariFav"), saran = $("#saranFav");
  cariFav.addEventListener("input", () => {
    saran.innerHTML = "";
    if (!M) return;
    const sudah = new Set(idCocok(state.nilai));
    const hasil = M.cari(cariFav.value).filter((c) => !sudah.has(c.id));
    for (const c of hasil) {
      const li = el("li");
      const b = el("button", { type: "button", role: "option" }, c.nama);
      b.addEventListener("click", () => {
        if (nilaiDi(c.id) !== 1) setNilai(c.id, 1);
        umumkan(`${c.nama} ditambahkan sebagai Cocok.`);
        cariFav.value = ""; saran.innerHTML = ""; $("#saranKosong").hidden = true; cariFav.setAttribute("aria-expanded", "false");
        segarkanTombolNilai(); renderPanelNilai(); renderBarNilai(); renderLangkah(); cariFav.focus();
      });
      li.append(b); saran.append(li);
    }
    $("#saranKosong").hidden = !(cariFav.value.trim().length >= 2 && hasil.length === 0);
    cariFav.setAttribute("aria-expanded", String(hasil.length > 0));
  });
  cariFav.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); const b = saran.querySelector("button"); if (b) b.click(); }
    if (e.key === "Escape") { saran.innerHTML = ""; cariFav.setAttribute("aria-expanded", "false"); }
  });

  // ---------- penanda langkah di kepala ----------
  function renderLangkah() {
    const ada = { 1: !!state.kueri, 2: idCocok(state.nilai).length > 0, 3: state.tahap === "cf" };
    const kini = state.tahap === "cf" ? 3 : state.kueri ? 2 : 1;
    document.querySelectorAll("#langkah li").forEach((li) => {
      const l = Number(li.dataset.l);
      li.classList.toggle("selesai", ada[l] && l !== kini);
      if (l === kini) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });
  }

  // ---------- peta ----------
  function siapkanPeta() {
    if (typeof L === "undefined") {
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
      m.bindPopup(`<b>${no}. ${c.nama.replace(/</g, "&lt;")}</b><br>★ ${teksRating(c)}${h.jarak != null ? ", " + fmtJarak(h.jarak) : ""}`);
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
  let konteks = { tahap: "cb", kueri: "", cocok: [], tetangga: [] };
  function render() {
    if (!M) return;
    $(".hasil").setAttribute("aria-busy", "false");
    $("#btnResetFilter").disabled = jumlahFilter() === 0;
    $("#btnResetFilter").textContent = jumlahFilter() ? `Hapus filter (${jumlahFilter()})` : "Hapus filter";
    renderFilterAktif();
    const cf = state.tahap === "cf";
    $("#tabCB").setAttribute("aria-selected", String(!cf)); $("#tabCF").setAttribute("aria-selected", String(cf));
    $("#tabCB").tabIndex = cf ? -1 : 0; $("#tabCF").tabIndex = cf ? 0 : -1;
    renderLangkah();

    const cocok = idCocok(state.nilaiDipakai), tidak = idTidak(state.nilaiDipakai);
    const filter = Object.assign({}, state.filter, { bukaPada: state.filter.buka === "sekarang" ? jamKini() : state.filter.buka || null });
    const r = M.rekomendasi({ tahap: state.tahap, kueri: state.kueri, cocok, tidak, filter,
      lokasi: state.lokasi, urut: state.urut });
    konteks = { tahap: state.tahap, kueri: state.kueri, cocok, tetangga: r.tetangga };

    let judul, jelas;
    if (cf) {
      judul = "Rekomendasi dari penilaianmu";
      if (M.metodeCF === "item") jelas = `Cafe yang sering disukai oleh orang yang sama dengan ${daftarNama(cocok, "atau")}.`;
      else if (r.tetangga.length) jelas = `Kami menemukan ${r.tetangga.length} orang yang seleranya paling mirip denganmu: mereka juga menyukai ${daftarNama(cocok, "atau")}. Ini cafe lain yang mereka sukai.`;
      else jelas = `Belum ada orang lain di data yang menyukai ${daftarNama(cocok, "atau")}, jadi daftar diurutkan dari cafe yang paling banyak disukai. Nilai lebih banyak cafe sebagai Cocok.`;
    } else if (state.kueri) {
      judul = `Sesuai seleramu: “${state.kueri}”`;
      jelas = "Diurutkan dari ulasan yang paling mirip dengan kalimatmu. Tekan Cocok atau Tidak supaya kami bisa mencarikan rekomendasi dari penilaianmu.";
    } else {
      judul = "Paling disukai";
      jelas = "Diurutkan dari rating yang memperhitungkan jumlah ulasan. Mulai dengan menulis tempat ngopi yang kamu cari di atas.";
    }
    if (state.urut === "jarak" && state.lokasi) jelas += " Diurutkan dari yang terdekat.";
    if (r.disembunyikan) jelas += ` ${r.disembunyikan} cafe yang kamu nilai Tidak disembunyikan.`;
    $("#judulHasil").textContent = judul;
    $("#penjelasan").textContent = jelas;
    renderBarNilai();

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

  function renderKosong(kueriTakDikenal) {
    const li = el("li", { class: "kosong" });
    const aksi = el("div", { class: "aksi-kosong" });
    if (kueriTakDikenal) {
      li.append(el("p", null, `Tidak ada ulasan yang memuat kata-kata “${state.kueri}”. Coba kata lain, misalnya “wifi”, “sawah”, atau “murah”.`));
      const b = el("button", { type: "button", class: "tombol" }, "Hapus kalimat");
      b.addEventListener("click", () => { $("#kueri").value = ""; cari(""); });
      aksi.append(b);
    } else {
      const f = state.filter;
      li.append(el("p", null, (f.hargaMaks || f.buka)
        ? "Tidak ada coffee shop yang memenuhi semua filter. Harga dan jam buka hanya tercatat untuk sebagian coffee shop, jadi coba longgarkan filter itu."
        : "Tidak ada coffee shop yang memenuhi semua filter."));
      if (jumlahFilter()) {
        const b = el("button", { type: "button", class: "tombol" }, `Hapus filter (${jumlahFilter()})`);
        b.addEventListener("click", hapusFilter); aksi.append(b);
      }
      if (state.kueri && state.tahap === "cb") {
        const b = el("button", { type: "button", class: "tombol garis" }, "Hapus kalimat");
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
      if ($("#judulHasil").getBoundingClientRect().top < 0) gulirKe($("#judulHasil"));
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

  // alasan singkat kenapa cafe muncul, dari data yang benar-benar dipakai model
  function alasan(id) {
    if (konteks.tahap === "cf") return M.alasanCF(id, konteks.cocok, konteks.tetangga);
    if (konteks.kueri) {
      const kata = M.kataPenentu(konteks.kueri, id);
      return kata.length ? "Ulasannya banyak membahas " + kata.map((w) => `“${w}”`).join(", ") : "";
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
    const fas = [c.wifi && "WiFi", c.wfa && "bisa kerja", c.parkir_gratis === true ? "parkir gratis" : c.parkir === true && "parkir"].filter(Boolean);
    if (fas.length) { sub.append(". "); sub.append(el("span", { class: "fas" }, fas.join(", "))); }
    const harga = teksHarga(c.range_harga);
    if (harga) sub.append(`. ${harga}`);
    if (h.jarak != null) { sub.append(". "); sub.append(el("span", { class: "jarak" }, fmtJarak(h.jarak))); }

    li.querySelector(".alasan").textContent = alasan(h.id);
    const grup = li.querySelector(".nilai");
    grup.setAttribute("aria-label", `Apakah ${c.nama} cocok untukmu?`);
    grup.title = "Cocok untukmu?";
    grup.querySelectorAll(".btn-nilai").forEach((b) => {
      b.setAttribute("aria-pressed", String(nilaiDi(h.id) === Number(b.dataset.v)));
      b.addEventListener("click", () => {
        beriNilai(h.id, Number(b.dataset.v));
        grup.querySelectorAll(".btn-nilai").forEach((x) => x.setAttribute("aria-pressed", String(nilaiDi(h.id) === Number(x.dataset.v))));
      });
    });
    li.querySelector(".bintang").textContent = teksRating(c);
    li.querySelector(".ulasan").textContent = c.ulasan ? angka(c.ulasan) + " ulasan" : "belum ada ulasan";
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

    const tak = "tidak diketahui";
    const dl = el("dl", { class: "info-cafe" });
    const baris2 = (k, v) => { dl.append(el("dt", null, k), el("dd", { class: v === tak ? "tak-tahu" : null }, v)); };
    baris2("Jam buka", teksJam(c) || tak);
    baris2("Harga", teksHarga(c.range_harga) || tak);
    baris2("Parkir", c.parkir_gratis === true ? "gratis" : c.parkir == null ? tak : !c.parkir ? "tidak ada" : c.parkir_gratis === false ? "ada, tidak gratis" : "ada");
    blok("Info", dl);

    const mirip = M.mirip(id, 4);
    if (mirip.length) {
      const ul = el("ul");
      for (const m of mirip) {
        const li = el("li");
        const b = el("button", { type: "button", class: "tautan" }, M.cafe[m.id].nama);
        b.addEventListener("click", () => isiRinci(box, m.id, asal != null ? asal : id));
        li.append(b); ul.append(li);
      }
      blok("Ulasannya mirip dengan", ul);
    }

    if (c.cuplikan && c.cuplikan.length) {
      const ul = el("ul", { class: "kutipan" });
      c.cuplikan.forEach((x) => { const li = el("li"); li.append(el("span", null, "★" + x.r), x.t); ul.append(li); });
      blok("Kata pengulas", ul, true);
    } else {
      blok("Kata pengulas", el("p", { class: "kecil" }, "Belum ada ulasan bertulisan untuk coffee shop ini."), true);
    }

    const aksi = el("div", { class: "aksi" });
    const url = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(c.nama + " " + c.kode);
    aksi.append(el("a", { class: "tombol garis", href: url, target: "_blank", rel: "noopener" }, "Buka di Google Maps"));
    box.append(aksi);
  }
})();