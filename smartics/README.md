# Versi SmartICS (Static Hosting)

Folder ini membangun Widget Library yang berjalan di dalam SmartICS: `https://<server>:5001/public/widget-library/`.
Halamannya **sama** dengan website, karena memakai file `app/`, `components/`, `lib/`, dan `data/` yang sama. Yang diganti hanya bagian yang butuh server:

| Website | SmartICS |
|---|---|
| Login Supabase | User & Role SmartICS. Role Admin otomatis superadmin; peran lain diatur di Admin > User |
| Supabase + backend Go | Tabel `swl_*` lewat Public API `database/query` |
| Build Manager, Trace & Verify, daftar partner | Tetap di website (kunci watermark tidak boleh ada di browser) |
| - | Menu **Buat Widget** (`#/buat`) |

## Pasang

1. Buat role database `swl_app`, database baru, lalu jalankan `schema.sql` di database itu.
2. Di ControlCenter tambah koneksi database (bawaan: alias `SWL_DB`, role `swl_app`). Password database hanya ada di ControlCenter. Nama alias lain diatur di langkah "Koneksi database" di bawah.
3. `npm ci && npm run build:smartics`
4. Salin isi `smartics/dist/public/widget-library` ke `hosting\public\widget-library`, dan `smartics/dist/private/widget-library` ke `hosting\private\widget-library`.

## Koneksi database (seperti SmartEAM)

Masuk dengan akun SmartICS role Admin, buka **Admin > Koneksi database** (`#/admin/koneksi`). Kalau database belum siap, tombol **Atur koneksi database** muncul di halaman error.

1. Tes koneksi dengan alias yang dipakai. User dan password API boleh kosong.
2. Buat tabel: unduh script untuk Script Editor SmartICS, atau unduh file SQL.
3. Cek sistem: semua tabel, kolom, dan tes tulis.
4. Unduh `config.js`, salin ke `hosting\private\widget-library\config.js`, muat ulang. Berlaku untuk semua PC, dan tidak ditimpa saat update.

Tanpa `config.js`, alias diambil dari `config/app.config.js`. File itu publik: jangan isi password atau kunci.
Setiap build memberi nomor versi baru pada semua file, jadi pengguna tidak perlu membersihkan cache.
Untuk menanam di dashboard, pakai widget IFrame dengan URL relatif `/public/widget-library/index.html`.

## Template tambahan untuk Buat Widget

`smartics/templates/templates.json` tidak masuk git. Buat dari folder berisi SVG dan `list.json` (`[{id, file, name, desc}]`):
`node smartics/test/builder.mjs --make-templates <folder>`. Tanpa file itu, hanya 9 template bawaan yang tampil.

## Data tidak hilang

- ID baris dibuat di browser, jadi permintaan yang diulang tidak membuat baris dobel.
- Kolom `rev` menolak simpan yang akan menimpa perubahan orang lain. Isian tetap ada di layar.
- Setelah menulis, baris dibaca lagi. Jawaban yang hilang di jaringan tidak dianggap gagal atau berhasil begitu saja.
- Catatan log menunggu di browser sampai server menerimanya.
- Widget yang diganti, dan widget atau konten yang dihapus, disimpan dulu di `swl_widget_versions`.
- Sesi habis: login muncul di atas halaman, isian tidak hilang.

Batasnya: pemeriksaan peran dilakukan di browser. Orang yang punya akun SmartICS dan paham API bisa menulis langsung ke tabel `swl_*`. Role `swl_app` hanya bisa menambah log, tidak bisa mengubah atau menghapusnya.

## Uji (database uji kosong, bukan database asli)

```bash
export PGURL=postgres://swl_app:...@localhost:5432/swl_test
node smartics/test/mock.mjs            # server tiruan, http://localhost:5001/public/widget-library/index.html
node smartics/test/builder.mjs         # hasil Buat Widget dan 306 widget library
node smartics/test/e2e.mjs             # klik di browser (perlu Playwright)
node smartics/test/load.mjs 100 30 0.05   # 100 orang, 30 detik, 5% permintaan dirusak
```
