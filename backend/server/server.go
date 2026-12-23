// Package server is the standalone app: one Go program that serves the built front end
// (package web) and the whole API. The API rules themselves live in backend/swl, shared
// with the Vercel functions.
package server

import (
	"io/fs"
	"log"
	"net/http"
	"net/url"
	"path"
	"strings"
	"time"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

// Options are the settings of one server.
type Options struct {
	PublicURL  string // address visitors use, e.g. https://widget.example.com; empty: taken from the request
	TrustProxy bool   // behind a reverse proxy: believe its X-Forwarded-* headers
	Files      fs.FS  // the built front end
}

type server struct {
	Options
	refresh  refresher
	logins   limiter
	widgets  widgetCache
	fileHTTP http.Handler
}

// New returns the handler for the whole app.
func New(o Options) http.Handler {
	o.PublicURL = strings.TrimRight(o.PublicURL, "/")
	s := &server{Options: o, fileHTTP: http.FileServerFS(o.Files)}
	mux := http.NewServeMux()
	s.routes(mux)
	return s.guard(mux)
}

func (s *server) routes(mux *http.ServeMux) {
	// actions shared with the Vercel site
	mux.HandleFunc("/api/v1/admin", func(w http.ResponseWriter, r *http.Request) {
		defer s.widgets.clear() // an admin may have changed a widget
		swl.ServeActions(w, r, swl.AdminActions, true)
	})
	mux.HandleFunc("/api/v1/builds", func(w http.ResponseWriter, r *http.Request) { swl.ServeActions(w, r, swl.BuildActions, true) })
	mux.HandleFunc("/api/v1/profile", func(w http.ResponseWriter, r *http.Request) { swl.ServeActions(w, r, swl.ProfileActions, false) })
	mux.HandleFunc("/api/v1/login-log", swl.LoginLog)
	mux.HandleFunc("/api/v1/partner-registered", swl.PartnerRegistered)
	mux.HandleFunc("/api/v1/request", swl.WidgetRequest)
	mux.HandleFunc("GET /api/v1/download", swl.WidgetDownload)
	mux.HandleFunc("GET /api/v1/preview", func(w http.ResponseWriter, r *http.Request) {
		// an uploaded SVG opened as a page must not run scripts on this site
		w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox")
		swl.WidgetPreview(w, r)
	})

	// login and session
	mux.HandleFunc("GET /api/v1/session", s.session)
	mux.HandleFunc("POST /api/v1/auth", s.auth)
	mux.HandleFunc("GET /auth/callback", s.authCallback)
	mux.HandleFunc("POST /api/v1/upload", s.upload)
	mux.HandleFunc("DELETE /api/v1/upload", s.deleteUpload)

	// data for the public pages
	mux.HandleFunc("GET /api/v1/home", s.home)
	mux.HandleFunc("GET /api/v1/widgets", s.listWidgets)
	mux.HandleFunc("GET /api/v1/widget", s.widget)
	mux.HandleFunc("GET /api/v1/content", s.content)
	mux.HandleFunc("GET /api/v1/content-item", s.contentItem)

	// data for the admin pages
	for name, fn := range adminPages {
		mux.HandleFunc("GET /api/v1/admin/"+name, s.adminPage(fn))
	}

	mux.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) { fail(w, http.StatusNotFound, "alamat API tidak dikenal") })
	mux.HandleFunc("/", s.static)
}

func fail(w http.ResponseWriter, status int, msg string) {
	swl.JSON(w, status, map[string]any{"ok": false, "error": msg})
}

// guard runs before every request: it cleans headers a visitor could fake, blocks writes that come
// from other websites, and turns the login cookies into the token the API code expects.
func (s *server) guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// only Vercel's own network sets these, and this app does not run there
		for k := range r.Header {
			if strings.HasPrefix(k, "X-Vercel-") || (!s.TrustProxy && strings.HasPrefix(k, "X-Forwarded-")) {
				r.Header.Del(k)
			}
		}
		if u, err := url.Parse(s.PublicURL); err == nil && u.Host != "" {
			r.Header.Set("X-Forwarded-Proto", u.Scheme)
			r.Header.Set("X-Forwarded-Host", u.Host)
		}
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "SAMEORIGIN")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		if r.Method != http.MethodGet && r.Method != http.MethodHead && !sameOrigin(r) {
			fail(w, http.StatusForbidden, "permintaan dari website lain ditolak")
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/") || strings.HasPrefix(r.URL.Path, "/auth/") {
			s.attachSession(w, r)
		}
		next.ServeHTTP(w, r)
	})
}

func sameOrigin(r *http.Request) bool {
	switch r.Header.Get("Sec-Fetch-Site") {
	case "same-origin", "none":
		return true
	case "":
	default:
		return false
	}
	o := r.Header.Get("Origin")
	if o == "" {
		return true // not a browser
	}
	u, err := url.Parse(o)
	return err == nil && (u.Host == r.Host || o == swl.Origin(r))
}

// static serves the front end; every page address gets index.html and the browser picks the screen.
func (s *server) static(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	p := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
	if st, err := fs.Stat(s.Files, p); err == nil && !st.IsDir() && p != "index.html" {
		if strings.HasPrefix(p, "assets/") { // names contain a hash of the content
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "public, max-age=3600")
		}
		s.fileHTTP.ServeHTTP(w, r)
		return
	}
	if strings.HasPrefix(p, "assets/") || strings.HasPrefix(p, "previews/") {
		http.NotFound(w, r)
		return
	}
	page, err := fs.ReadFile(s.Files, "index.html")
	if err != nil {
		http.Error(w, "Layar belum dibangun. Jalankan `npm run build` di folder web, lalu bangun ulang program Go.", http.StatusServiceUnavailable)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	_, _ = w.Write(page)
}

// CleanupLoop deletes expired build ZIPs at start and then once a day.
func CleanupLoop() {
	if !swl.HasSupabase() || !swl.HasServiceKey() {
		return
	}
	for {
		if n, err := swl.CleanupExpiredBuilds(); err != nil {
			log.Println("hapus ZIP kedaluwarsa:", err)
		} else if n > 0 {
			log.Printf("hapus ZIP kedaluwarsa: %d", n)
		}
		time.Sleep(24 * time.Hour)
	}
}
