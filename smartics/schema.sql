-- SmartICS Widget Library: tabel aplikasi untuk versi SmartICS (Static Hosting).
-- Jalankan sekali di database PostgreSQL baru, misalnya "smartics_widget_library". Aman dijalankan ulang.
-- Semua kolom memakai TEXT/INTEGER dan nama yang bukan kata kunci SQL, karena Public API SmartICS menolak kata kunci.
-- Waktu disimpan sebagai teks ISO UTC. Kolom rev adalah kode acak yang berganti setiap kali baris disimpan,
-- dipakai untuk menolak simpan yang akan menimpa perubahan orang lain.

CREATE TABLE IF NOT EXISTS swl_widgets (
  slug             TEXT PRIMARY KEY,
  widget_name      TEXT NOT NULL,
  kind_text        TEXT,
  categories_json  TEXT NOT NULL DEFAULT '[]',
  template_name    TEXT,
  descr_text       TEXT,
  props_json       TEXT NOT NULL DEFAULT '[]',
  file_name        TEXT,
  svg_text         TEXT NOT NULL,
  preview_text     TEXT,
  is_hidden        INTEGER NOT NULL DEFAULT 0,
  created_on       TEXT NOT NULL,
  updated_on       TEXT,
  uploaded_by      TEXT,
  uploaded_by_name TEXT,
  updated_by       TEXT,
  updated_by_name  TEXT,
  rev              TEXT NOT NULL
);

-- salinan versi lama setiap kali file widget diganti, atau widget, berita, package dan update dihapus
CREATE TABLE IF NOT EXISTS swl_widget_versions (
  version_id    TEXT PRIMARY KEY,
  slug          TEXT NOT NULL,
  saved_on      TEXT NOT NULL,
  saved_by_name TEXT,
  reason_text   TEXT,
  row_json      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS swl_widget_versions_slug ON swl_widget_versions (slug, saved_on);

-- berita, package dan update (post_type = news | packages | updates)
CREATE TABLE IF NOT EXISTS swl_posts (
  post_id           TEXT PRIMARY KEY,
  post_type         TEXT NOT NULL,
  post_date         TEXT NOT NULL,
  title_text        TEXT,
  version_text      TEXT,
  template_name     TEXT,
  category_name     TEXT,
  descr_text        TEXT,
  body_text         TEXT,
  widget_slugs_json TEXT,
  image_id          TEXT,
  created_on        TEXT NOT NULL,
  created_by        TEXT,
  created_by_name   TEXT,
  rev               TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS swl_posts_type ON swl_posts (post_type, post_date);

-- gambar sampul dan foto profil (data URI)
CREATE TABLE IF NOT EXISTS swl_files (
  file_id    TEXT PRIMARY KEY,
  data_text  TEXT NOT NULL,
  created_on TEXT NOT NULL,
  created_by TEXT
);

-- pengguna: dicatat saat pertama login dengan akun SmartICS. Tidak ada password di sini.
CREATE TABLE IF NOT EXISTS swl_users (
  user_key      TEXT PRIMARY KEY,
  login_name    TEXT NOT NULL,
  full_name     TEXT,
  company_name  TEXT,
  phone_text    TEXT,
  email_text    TEXT,
  avatar_id     TEXT,
  role_code     TEXT NOT NULL DEFAULT 'member',
  status_code   TEXT NOT NULL DEFAULT 'approved',
  created_on    TEXT NOT NULL,
  rev           TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS swl_audit_log (
  log_id       TEXT PRIMARY KEY,
  created_on   TEXT NOT NULL,
  actor_id     TEXT,
  actor_name   TEXT,
  actor_role   TEXT,
  action_code  TEXT NOT NULL,
  entity_type  TEXT NOT NULL,
  entity_id    TEXT,
  summary_text TEXT,
  details_json TEXT
);
CREATE INDEX IF NOT EXISTS swl_audit_log_time ON swl_audit_log (created_on);

CREATE TABLE IF NOT EXISTS swl_login_log (
  log_id     TEXT PRIMARY KEY,
  created_on TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  user_name  TEXT,
  role_code  TEXT
);
CREATE INDEX IF NOT EXISTS swl_login_log_time ON swl_login_log (created_on);

CREATE TABLE IF NOT EXISTS swl_downloads (
  log_id      TEXT PRIMARY KEY,
  created_on  TEXT NOT NULL,
  widget_slug TEXT NOT NULL,
  user_id     TEXT
);
CREATE INDEX IF NOT EXISTS swl_downloads_time ON swl_downloads (created_on);

CREATE TABLE IF NOT EXISTS swl_requests (
  log_id       TEXT PRIMARY KEY,
  created_on   TEXT NOT NULL,
  widget_slug  TEXT,
  sender_name  TEXT,
  email_text   TEXT,
  company_name TEXT
);
CREATE INDEX IF NOT EXISTS swl_requests_time ON swl_requests (created_on);

-- menu Buat Widget: draft milik masing-masing pengguna
CREATE TABLE IF NOT EXISTS swl_drafts (
  draft_id     TEXT PRIMARY KEY,
  owner_key    TEXT NOT NULL,
  draft_name   TEXT NOT NULL,
  svg_text     TEXT NOT NULL,
  preview_text TEXT,
  created_on   TEXT NOT NULL,
  updated_on   TEXT NOT NULL,
  rev          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS swl_drafts_owner ON swl_drafts (owner_key, updated_on);

-- Hak akses. Buat dulu user database khusus "swl_app" (password dibuat sendiri, jangan pakai user postgres),
-- lalu pakai user itu di alias SWL_DB. Catatan log hanya bisa ditambah, tidak bisa diubah atau dihapus lewat aplikasi.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swl_app') THEN
    GRANT USAGE ON SCHEMA public TO swl_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON swl_widgets, swl_posts, swl_drafts TO swl_app;
    GRANT SELECT, INSERT, UPDATE ON swl_users TO swl_app;
    GRANT SELECT, INSERT ON swl_files, swl_widget_versions, swl_audit_log, swl_login_log, swl_downloads, swl_requests TO swl_app;
  END IF;
END $$;
