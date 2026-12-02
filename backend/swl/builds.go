package swl

import (
	"archive/zip"
	"bytes"
	"errors"
	"fmt"
	"net/http"
	"time"
)

// BuildActions are the calls behind POST /api/v1/builds (Build Manager and Trace & Verify).
var BuildActions = map[string]func(r *http.Request, me *User, a Args) (map[string]any, error){
	"listPartners": func(_ *http.Request, me *User, _ Args) (map[string]any, error) {
		p, err := ListPartnersForBuild(me.DB())
		return map[string]any{"partners": p}, err
	},
	"listBuilds": func(_ *http.Request, me *User, _ Args) (map[string]any, error) {
		b, err := ListBuilds(me.DB())
		return map[string]any{"builds": b}, err
	},
	"start": func(_ *http.Request, me *User, a Args) (map[string]any, error) {
		return startBuild(me, a.Str("partnerId"), a.Str("packageName"), stringList(a["widgetSlugs"]))
	},
	"batch":       runBuildBatch,
	"downloadUrl": buildDownloadURL,
	"status":      buildStatus,
	"rebuild":     rebuildFromHistory,
	"trace":       traceWatermark,
}

func stringList(v any) []string {
	list, _ := v.([]any)
	seen := map[string]bool{}
	var out []string
	for _, x := range list {
		s, ok := x.(string)
		if ok && s != "" && !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	return out
}

// ListPartnersForBuild: every partner account, for the Build Manager.
func ListPartnersForBuild(db *DB) ([]Row, error) {
	var rows []Row
	err := db.Select("profiles", Q{"select": "id,full_name,email,company,status,partner_unique_id", "role": "eq.partner", "order": "full_name"}, &rows)
	return rows, err
}

// ListBuilds: the latest 100 builds.
func ListBuilds(db *DB) ([]Row, error) {
	var rows []Row
	err := db.Select("widget_builds", Q{"select": "id,partner_name,partner_unique_id,package_name,widget_count,widget_slugs,status,watermark_id,zip_path,zip_expires_at,built_by_name,built_at", "order": "built_at.desc", "limit": "100"}, &rows)
	return rows, err
}

func ensurePartnerUniqueID(db *DB, partnerID string) (string, error) {
	p, err := db.One("profiles", Q{"select": "partner_unique_id", "id": Eq(partnerID)})
	if err != nil {
		return "", err
	}
	if id := p.Str("partner_unique_id"); id != "" {
		return id, nil
	}
	id := GenPartnerUniqueID()
	_, err = db.Update("profiles", Q{"id": Eq(partnerID)}, Row{"partner_unique_id": id})
	return id, err
}

// SVG source: the database row (uploaded/edited) first, then the bundled master file.
func sourceSvg(db *DB, slug string) string {
	if r, _ := db.One("widgets", Q{"select": "svg", "slug": Eq(slug)}); r.Str("svg") != "" {
		return r.Str("svg")
	}
	return BundledSvg(slug)
}

// step 1: create the build row and tell the browser how many batches to run
func startBuild(me *User, partnerID, packageName string, slugs []string) (map[string]any, error) {
	db := me.DB()
	if !HasWatermarkSecret() {
		return nil, errors.New("WATERMARK_SECRET belum diisi di Vercel env — set dulu sebelum build (lihat catatan di bawah tombol).")
	}
	if partnerID == "" {
		return nil, errors.New("Pilih partner dulu.")
	}
	if len(slugs) == 0 {
		return nil, errors.New("Pilih minimal 1 widget.")
	}
	partner, err := db.One("profiles", Q{"select": "full_name,email,role,status", "id": Eq(partnerID)})
	if err != nil {
		return nil, err
	}
	if partner == nil || partner.Str("role") != "partner" {
		return nil, errors.New("Akun yang dipilih bukan partner.")
	}
	puid, err := ensurePartnerUniqueID(db, partnerID)
	if err != nil {
		return nil, err
	}
	wmID := GenWatermarkID()
	total := (len(slugs) + BatchSize - 1) / BatchSize
	var pkg any
	if packageName != "" {
		pkg = packageName
	}
	name := firstNonEmpty(partner.Str("full_name"), partner.Str("email"))
	rows, err := db.Insert("widget_builds", Row{
		"partner_id": partnerID, "partner_name": name, "partner_unique_id": puid,
		"package_name": pkg, "widget_slugs": slugs, "widget_count": len(slugs),
		"status": "building", "total_batches": total, "completed_batches": 0, "watermark_id": wmID,
		"built_by": me.ID, "built_by_name": me.Name,
	})
	if err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, errors.New("Build gagal dibuat.")
	}
	id := rows[0]["id"]
	Audit(db, me, "build.start", "widget_builds", id, fmt.Sprintf("%s - %d widget", name, len(slugs)), nil)
	return map[string]any{"buildId": id, "totalBatches": total, "watermarkId": wmID}, nil
}

// step 2: watermark + minify + upload one batch of SVGs as temp files
func runBuildBatch(_ *http.Request, me *User, a Args) (out map[string]any, err error) {
	db, buildID := me.DB(), a.Str("buildId")
	idx := 0
	if f, ok := a["batchIndex"].(float64); ok {
		idx = int(f)
	}
	defer func() {
		if err != nil {
			_, _ = db.Update("widget_builds", Q{"id": Eq(buildID)}, Row{"status": "failed", "error_message": err.Error()})
		}
	}()
	build, err := db.One("widget_builds", Q{"select": "*", "id": Eq(buildID)})
	if err != nil {
		return nil, err
	}
	if build == nil {
		return nil, errors.New("Build tidak ditemukan.")
	}
	total := int(num(build["total_batches"]))
	switch build.Str("status") {
	case "failed":
		return nil, errors.New(firstNonEmpty(build.Str("error_message"), "Build sebelumnya gagal."))
	case "done":
		return map[string]any{"done": true, "completedBatches": total, "totalBatches": total, "zipPath": build["zip_path"]}, nil
	}
	all := stringList(build["widget_slugs"])
	from, to := idx*BatchSize, (idx+1)*BatchSize
	if from >= len(all) || idx < 0 {
		return nil, errors.New("Batch kosong (index di luar jangkauan).")
	}
	if to > len(all) {
		to = len(all)
	}
	for _, slug := range all[from:to] {
		svg := sourceSvg(db, slug)
		if svg == "" {
			continue // widget deleted after the build started
		}
		if err := db.Upload(BuildBucket, fmt.Sprintf("tmp/%s/%s.svg", buildID, slug), []byte(WatermarkSvg(svg, build.Str("watermark_id"))), "image/svg+xml", true); err != nil {
			return nil, fmt.Errorf("Upload %s gagal: %w", slug, err)
		}
	}
	done := idx + 1
	if _, err := db.Update("widget_builds", Q{"id": Eq(buildID)}, Row{"completed_batches": done}); err != nil {
		return nil, err
	}
	if done >= total {
		return finalizeBuild(db, me, build, all, total)
	}
	return map[string]any{"done": false, "completedBatches": done, "totalBatches": total}, nil
}

func num(v any) float64 {
	f, _ := v.(float64)
	return f
}

// step 3 (after the last batch): zip the temp files, upload the ZIP, remove the temp files
func finalizeBuild(db *DB, me *User, build Row, slugs []string, total int) (map[string]any, error) {
	id := build.Str("id")
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	found := 0
	var tmp []string
	for _, slug := range slugs {
		p := fmt.Sprintf("tmp/%s/%s.svg", id, slug)
		tmp = append(tmp, p)
		data, err := db.Download(BuildBucket, p)
		if err != nil || data == nil {
			continue // skipped during batching
		}
		f, err := zw.CreateHeader(&zip.FileHeader{Name: slug + ".svg", Method: zip.Deflate, Modified: time.Now()})
		if err != nil {
			return nil, err
		}
		if _, err := f.Write(data); err != nil {
			return nil, err
		}
		found++
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	zipPath := fmt.Sprintf("builds/build_%s_%s.zip", id, build.Str("watermark_id"))
	if err := db.Upload(BuildBucket, zipPath, buf.Bytes(), "application/zip", true); err != nil {
		return nil, fmt.Errorf("Gagal membuat ZIP: %w", err)
	}
	_ = db.Remove(BuildBucket, tmp)
	expires := time.Now().Add(RetentionDays * 24 * time.Hour).UTC().Format(time.RFC3339)
	if _, err := db.Update("widget_builds", Q{"id": Eq(id)}, Row{"status": "done", "zip_path": zipPath, "zip_expires_at": expires}); err != nil {
		return nil, err
	}
	Audit(db, me, "build.done", "widget_builds", id, fmt.Sprintf("%s - %d/%d widget ter-zip", build.Str("partner_name"), found, int(num(build["widget_count"]))), nil)
	return map[string]any{"done": true, "completedBatches": total, "totalBatches": total, "zipPath": zipPath}, nil
}

// a signed, 10-minute download link (the bucket is private)
func buildDownloadURL(_ *http.Request, me *User, a Args) (map[string]any, error) {
	db := me.DB()
	b, err := db.One("widget_builds", Q{"select": "zip_path,status,zip_expires_at", "id": Eq(a.Str("buildId"))})
	if err != nil {
		return nil, err
	}
	if b.Str("zip_path") == "" {
		return nil, errors.New("ZIP belum siap.")
	}
	if exp, err := time.Parse(time.RFC3339, b.Str("zip_expires_at")); err == nil && exp.Before(time.Now()) {
		return nil, errors.New("ZIP sudah dihapus otomatis (lewat 2 hari). Build ulang untuk mengunduh lagi.")
	}
	u, err := db.SignedURL(BuildBucket, b.Str("zip_path"), 600)
	if err != nil {
		return nil, err
	}
	return map[string]any{"url": u}, nil
}

func buildStatus(_ *http.Request, me *User, a Args) (map[string]any, error) {
	b, err := me.DB().One("widget_builds", Q{"select": "status,completed_batches,total_batches,error_message,zip_path", "id": Eq(a.Str("buildId"))})
	if err != nil {
		return nil, err
	}
	if b == nil {
		return nil, errors.New("Build tidak ditemukan.")
	}
	return b, nil
}

// repeat a past build (new watermark, same partner and widgets) when its ZIP already expired
func rebuildFromHistory(_ *http.Request, me *User, a Args) (map[string]any, error) {
	old, err := me.DB().One("widget_builds", Q{"select": "partner_id,package_name,widget_slugs", "id": Eq(a.Str("buildId"))})
	if err != nil {
		return nil, err
	}
	if old == nil {
		return nil, errors.New("Riwayat build tidak ditemukan.")
	}
	return startBuild(me, old.Str("partner_id"), old.Str("package_name"), stringList(old["widget_slugs"]))
}

// Trace & Verify: find the watermark in a suspect SVG and match it to the build history
func traceWatermark(_ *http.Request, me *User, a Args) (map[string]any, error) {
	token := ExtractWatermarkToken(a.Str("svg"))
	if token == "" {
		return map[string]any{"found": false}, nil
	}
	id := VerifyWatermark(token)
	if id == "" {
		return map[string]any{"found": true, "valid": false}, nil
	}
	b, err := me.DB().One("widget_builds", Q{"select": "id,partner_name,partner_unique_id,package_name,widget_count,built_at,built_by_name", "watermark_id": Eq(id)})
	if err != nil {
		return nil, err
	}
	if b == nil {
		return map[string]any{"found": true, "valid": true, "matched": false, "watermarkId": id}, nil
	}
	return map[string]any{"found": true, "valid": true, "matched": true, "watermarkId": id, "build": b}, nil
}

// CleanupExpiredBuilds deletes expired ZIPs (the build rows stay, with zip_path emptied).
func CleanupExpiredBuilds() (int, error) {
	db, err := AdminDB()
	if err != nil {
		return 0, err
	}
	var rows []Row
	if err := db.Select("widget_builds", Q{"select": "id,zip_path", "status": "eq.done", "zip_path": "not.is.null", "zip_expires_at": "lt." + time.Now().UTC().Format(time.RFC3339)}, &rows); err != nil {
		return 0, err
	}
	if len(rows) == 0 {
		return 0, nil
	}
	var paths, ids []string
	for _, r := range rows {
		if p := r.Str("zip_path"); p != "" {
			paths = append(paths, p)
		}
		ids = append(ids, r.Str("id"))
	}
	_ = db.Remove(BuildBucket, paths)
	_, err = db.Update("widget_builds", Q{"id": "in.(" + joinComma(ids) + ")"}, Row{"zip_path": nil})
	return len(rows), err
}

func joinComma(s []string) string {
	var b bytes.Buffer
	for i, x := range s {
		if i > 0 {
			b.WriteByte(',')
		}
		b.WriteString(x)
	}
	return b.String()
}
