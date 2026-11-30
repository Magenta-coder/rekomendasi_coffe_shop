# Ngopi di Jogja: website rekomendasi coffee shop Yogyakarta dan Bantul

Website statis (HTML, CSS, JavaScript) tanpa server. Rekomendasi dihitung di browser dari `data/cafe.json`, yang dibuat oleh notebook `rekomendasi_coffee_shop.ipynb`.

## Alur sistem
1. **Tahap 1, onboarding (Content-Based Filtering):** pengunjung menulis seleranya, situs mengurutkan coffee shop dengan TF-IDF + cosine similarity.
2. **Tahap 2, feedback:** pengunjung menilai coffee shop **Cocok** atau **Tidak**.
3. **Tahap 3, Collaborative Filtering (memory-based):** dari coffee shop yang dinilai Cocok, situs memakai User-KNN (atau Item-KNN, sesuai hasil evaluasi di notebook).

## Isi folder
```
index.html        halaman utama (3 langkah, daftar 10 per halaman, peta, panel penilaian)
cara-kerja.html   penjelasan metode, metrik, dan hasil evaluasi
css/style.css     tampilan
js/rekom.js       logika: TF-IDF + cosine (Tahap 1), User-KNN / Item-KNN (Tahap 3), filter, jarak
js/app.js         antarmuka halaman utama
js/evaluasi.js    mengisi tabel evaluasi di cara-kerja.html
data/cafe.js      hasil ekspor notebook: info cafe, cuplikan ulasan, kosakata + idf, daftar suka anonim, hasil evaluasi
data/cafe.json    salinan data yang sama dalam format JSON (cadangan)
```

## Memperbarui data
1. Buka `rekomendasi_coffee_shop.ipynb` di Google Colab, pilih **Runtime → Run all**, lalu unggah `dataset.zip` saat diminta.
2. Di akhir, `cafe.json` dan file CSV hasil evaluasi akan terunduh.
3. Timpa `data/cafe.js` (dan `data/cafe.json`) dengan file baru, lalu push ke GitHub (Vercel akan deploy ulang otomatis).

<<<<<<< HEAD

=======
>>>>>>> 8cdd62b96f170e40655dd8d82de47e180a117ccc
## Penilaian pengguna
Penilaian "Cocok" / "Tidak" disimpan di localStorage browser masing-masing pengunjung (kunci `ngopi-jogja-nilai`), tidak dikirim ke server. Pengunjung bisa menghapusnya lewat tombol "Hapus semua penilaian".