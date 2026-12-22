# SmartICS Widget Library

Website katalog widget SCADA SmartICS: dashboard, daftar widget (50 per halaman, filter kategori, pencarian), detail widget dengan simulasi langsung, tombol Request ke WhatsApp, serta login member / daftar partner untuk download.

Dibuat dengan **TypeScript** (React / Next.js 14, App Router) untuk frontend, **Go** untuk backend (Vercel Go Functions di folder `api/v1`, kode bersama di `backend/swl`), dan Supabase (database + login + storage). Tanpa Supabase pun website tetap jalan memakai data bawaan di folder `data/`, hanya login dan download yang nonaktif.

## Jalankan di komputer

Perlu Node.js 20+ dan Go 1.22+.

```bash
npm install
cp .env.example .env.local   # isi kunci Supabase (opsional)
npm run dev:api              # terminal 1: backend Go di http://localhost:8080 (baca env dari shell, mis. `set -a; . ./.env.local; set +a`)
npm run dev                  # terminal 2: buka http://localhost:3000 (permintaan /api/v1/* diteruskan ke backend Go)
```

Cek kode: `npm run typecheck` (TypeScript) dan `npm run test:api` (Go).

## Struktur

| Bagian | Bahasa | Lokasi |
|---|---|---|
| Halaman, komponen, tampilan | TypeScript (React / Next.js) | `app/`, `components/`, `lib/` |
| API backend: admin, Build Manager & watermark, Trace & Verify, profil, download, preview, request, login log, cron | Go | `api/v1/*.go` (satu file = satu Vercel Function), `backend/swl/` (logika bersama) |
| Database, login, file | Supabase | `supabase/schema.sql` |

## Versi SmartICS

Library yang sama juga bisa dibuka di dalam SmartICS (Static Hosting), dengan login SmartICS dan menu Buat Widget. Cara build dan pasang: [smartics/README.md](smartics/README.md).

## Deploy ke Vercel (bisa diakses siapa saja)

1. **Supabase**: buat project gratis di supabase.com.
   - SQL Editor → tempel isi `supabase/schema.sql` → Run.
   - Authentication → Sign In / Providers → Email: matikan **Confirm email** supaya partner langsung bisa download setelah daftar (kalau dibiarkan aktif, partner harus klik link di email dulu).
   - Authentication → URL Configuration → Site URL: isi alamat Vercel nanti (mis. `https://smartics-widget-library.vercel.app`).
2. **Isi database** (opsional): widget otomatis diambil dari data bawaan di repo selama tabel `widgets` masih kosong, jadi langkah ini boleh dilewati. Kalau ingin mengelola widget dari Supabase, jalankan `npm run seed` (perlu Node.js 20+ dan `.env.local`).
3. **GitHub**: push folder ini ke repository GitHub.
4. **Vercel**: Add New → Project → pilih repository → Environment Variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `WATERMARK_SECRET` (opsional `FONNTE_TOKEN`, `ADMIN_WHATSAPP`, `CRON_SECRET`) → Deploy. Vercel otomatis membangun frontend Next.js dan fungsi Go di `api/v1` sekaligus.

## Akun & peran

- **Superadmin**: pemilik, bisa semua termasuk mengatur akun admin. Set sekali lewat SQL Editor (baris terakhir `supabase/schema.sql`).
- **Admin**: engineer SmartICS. Bisa membuka /admin (widget, berita, package, update, partner, member, audit trail), tapi tidak bisa mengubah akun admin/superadmin.
- **Member**: sales SmartICS, bisa download.
- **Partner**: daftar sendiri di `/daftar-partner`, bisa download setelah disetujui admin atau superadmin.
- Setiap akun punya halaman `/profil` untuk ganti nama, foto, email, dan password.
- Gambar (sampul berita/package/update dan foto profil) disimpan di Supabase Storage bucket `images`; file ikut terhapus saat record dihapus atau gambarnya diganti.
- Semua perubahan record tercatat di tabel `audit_log` (Admin > Audit trail).

## Mengubah isi

- **Update, package, berita**: tambah baris di tabel `updates`, `packages`, `news` lewat Supabase Table Editor. Dashboard langsung ikut berubah.
- **Widget baru**: taruh SVG hasil konversi di satu folder, lalu
  ```bash
  python3 scripts/build-data.py <folder-svg> [<folder-lain>]
  npm run seed
  ```
  Script ini membuat `data/widgets.json`, `data/widget-svgs.json`, dan gambar thumbnail di `public/previews/`. Kategori (WTP, Power, Production, Piping, Instrumentation) ditentukan dari nama file di `scripts/build-data.py` dan bisa diubah per widget di kolom `categories` tabel `widgets`.
- **Nomor WhatsApp**: `lib/site.js` (`WHATSAPP`).

## Catatan keamanan

Download dicek di backend Go (harus login). Simulasi di halaman detail tetap memuat SVG widget di browser, jadi orang yang paham teknis masih bisa menyalinnya dari situ.
