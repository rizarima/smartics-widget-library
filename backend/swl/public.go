package swl

import (
	"fmt"
	"log"
	"net/http"
	"net/url"
	"strings"
)

func clip(s string) string {
	r := []rune(s)
	if len(r) > 200 {
		r = r[:200]
	}
	return string(r)
}

// LoginLog: called once right after a successful sign-in, to record who logged in, when, and from where.
func LoginLog(w http.ResponseWriter, r *http.Request) {
	if !OnlyPost(w, r) {
		return
	}
	u := CurrentUser(r)
	if u == nil {
		JSON(w, http.StatusUnauthorized, map[string]any{"ok": false})
		return
	}
	country, city := Geo(r)
	err := u.DB().InsertQuiet("login_log", Row{"user_id": u.ID, "user_name": u.Name, "email": u.Email, "role": u.Role, "country": country, "city": city})
	if err != nil {
		log.Println("login-log:", err)
	}
	JSON(w, http.StatusOK, map[string]any{"ok": err == nil})
}

// PartnerRegistered tells the admin on WhatsApp that a new partner is waiting (needs FONNTE_TOKEN).
func PartnerRegistered(w http.ResponseWriter, r *http.Request) {
	if !OnlyPost(w, r) {
		return
	}
	u := CurrentUser(r)
	if u == nil || u.Role != "partner" || u.Status != "pending" {
		JSON(w, http.StatusOK, map[string]any{"ok": false})
		return
	}
	sent := SendWhatsApp(AdminPhone(), fmt.Sprintf("Pendaftaran partner baru di %s:\n%s (%s)\n%s · %s\n\nSetujui di %s/admin/partner", SiteName, u.Name, u.Company, u.Email, u.Phone, Origin(r)))
	JSON(w, http.StatusOK, map[string]any{"ok": true, "sent": sent})
}

// WidgetRequest keeps a copy of every WhatsApp request (anyone may send one).
func WidgetRequest(w http.ResponseWriter, r *http.Request) {
	if !OnlyPost(w, r) {
		return
	}
	a, _ := ReadArgs(r)
	if HasSupabase() {
		db := UserDB(anonKey())
		if tok := accessToken(r); tok != "" {
			db = UserDB(tok)
		}
		if err := db.InsertQuiet("widget_requests", Row{"widget_slug": clip(a.Str("slug")), "name": clip(a.Str("name")), "email": clip(a.Str("email")), "company": clip(a.Str("company"))}); err != nil {
			log.Println("request:", err)
		}
	}
	JSON(w, http.StatusOK, map[string]any{"ok": true})
}

func slugParam(r *http.Request) string {
	s := r.URL.Query().Get("slug")
	if s == "" || strings.ContainsAny(s, "/\\") {
		return ""
	}
	return s
}

// WidgetDownload: the widget's SVG file, for members, admins and approved partners only.
func WidgetDownload(w http.ResponseWriter, r *http.Request) {
	slug := slugParam(r)
	if slug == "" {
		http.NotFound(w, r)
		return
	}
	u := CurrentUser(r)
	if u == nil {
		http.Redirect(w, r, "/login?next="+url.QueryEscape("/widgets/"+slug), http.StatusFound)
		return
	}
	if !u.CanDownload() {
		http.Redirect(w, r, "/widgets/"+url.PathEscape(slug), http.StatusFound)
		return
	}
	db := u.DB()
	var svg, file string
	if row, _ := db.One("widgets", Q{"select": "slug,svg,file_name,hidden", "slug": Eq(slug)}); row != nil {
		if h, _ := row["hidden"].(bool); h {
			http.NotFound(w, r)
			return
		}
		svg, file = row.Str("svg"), row.Str("file_name")
	} else if b := BundledWidget(slug); b != nil {
		svg, file = BundledSvg(slug), b.Str("file_name")
	}
	if svg == "" {
		http.NotFound(w, r)
		return
	}
	country, city := Geo(r)
	if err := db.InsertQuiet("downloads", Row{"widget_slug": slug, "user_id": u.ID, "country": country, "city": city}); err != nil {
		log.Println("download log:", err)
	}
	file = strings.ReplaceAll(firstNonEmpty(file, slug+".svg"), `"`, "")
	w.Header().Set("Content-Type", "image/svg+xml; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+file+`"`)
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write([]byte(svg))
}

// WidgetPreview: thumbnail of an uploaded widget; built-in widgets use /previews/<slug>.svg.
func WidgetPreview(w http.ResponseWriter, r *http.Request) {
	slug := slugParam(r)
	if slug == "" {
		http.NotFound(w, r)
		return
	}
	if HasSupabase() {
		if row, _ := UserDB(anonKey()).One("widgets", Q{"select": "preview_svg", "slug": Eq(slug)}); row.Str("preview_svg") != "" {
			w.Header().Set("Content-Type", "image/svg+xml; charset=utf-8")
			w.Header().Set("Cache-Control", "public, max-age=300, s-maxage=86400")
			_, _ = w.Write([]byte(row.Str("preview_svg")))
			return
		}
	}
	http.Redirect(w, r, "/previews/"+url.PathEscape(slug)+".svg", http.StatusFound)
}

// CronCleanupBuilds runs daily (vercel.json "crons") and deletes expired build ZIPs.
func CronCleanupBuilds(w http.ResponseWriter, r *http.Request) {
	secret := lookupEnv("CRON_SECRET")
	isCron := r.Header.Get("X-Vercel-Cron") != ""
	if !isCron && (secret == "" || r.Header.Get("Authorization") != "Bearer "+secret) {
		JSON(w, http.StatusUnauthorized, map[string]any{"error": "unauthorized"})
		return
	}
	n, err := CleanupExpiredBuilds()
	if err != nil {
		JSON(w, http.StatusInternalServerError, map[string]any{"error": err.Error()})
		return
	}
	JSON(w, http.StatusOK, map[string]any{"deleted": n})
}
