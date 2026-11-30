# Ngopi di Jogja: website rekomendasi coffee shop Yogyakarta dan Bantul

Website statis (HTML, CSS, JavaScript) tanpa server. Rekomendasi dihitung di browser dari `data/cafe.json`, yang dibuat oleh notebook `rekomendasi_coffee_shop.ipynb`.

## Isi folder
```
index.html        halaman utama
css/style.css     tampilan
js/rekom.js       logika: pencarian Query Likelihood, umpan balik relevansi (RM3), rekomendasi dari cafe favorit (Content-Based + Item-KNN + Graph RWR), filter, jarak
js/app.js         antarmuka: daftar 10 per halaman, detail, favorit, penilaian, peta (Leaflet + OpenStreetMap), tabel evaluasi
data/cafe.js      data hasil ekspor notebook: info cafe, cuplikan ulasan, indeks QL, daftar cafe mirip, hasil evaluasi
data/cafe.json    salinan data yang sama dalam format JSON (cadangan)
vercel.json       pengaturan Vercel
```

## Memperbarui data
1. Buka `rekomendasi_coffee_shop.ipynb` di Google Colab, pilih **Runtime → Run all**, lalu unggah `dataset.zip` saat diminta.
2. Di akhir, `cafe.json` dan file CSV hasil evaluasi akan terunduh.
3. Timpa `data/cafe.js` (dan `data/cafe.json`) dengan file baru, lalu push ke GitHub (Vercel akan deploy ulang otomatis).

## Coba di komputer
Cukup klik dua kali `index.html`. Catatan: fitur "Pakai lokasi saya" hanya berjalan di situs HTTPS (Vercel) atau `localhost` (`python -m http.server 8000` lalu buka http://localhost:8000). Peta butuh koneksi internet.

## Deploy gratis ke Vercel

**Cara A: lewat GitHub (disarankan)**
1. Buat repository baru di GitHub, lalu unggah semua isi folder ini (bukan folder induknya).
2. Masuk ke vercel.com dengan akun GitHub (paket Hobby, gratis).
3. Klik **Add New → Project**, pilih repository tadi, lalu klik **Import**.
4. Framework Preset: **Other**. Build Command dan Output Directory dibiarkan kosong.
5. Klik **Deploy**. Situs aktif di alamat `nama-proyek.vercel.app`.

**Cara B: lewat terminal**
```
npm i -g vercel
vercel          # pertama kali: login lalu ikuti pertanyaannya
vercel --prod
```

## Penilaian pengguna
Penilaian "Cocok" / "Tidak cocok" disimpan di localStorage browser masing-masing pengunjung (kunci `ngopi-jogja-nilai`), tidak dikirim ke server. Pengunjung bisa menghapusnya lewat tombol "Hapus semua penilaian".
