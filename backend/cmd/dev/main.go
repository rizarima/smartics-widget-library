// Local development server for the Go backend: serves every /api/v1 function on one port.
// Run `npm run dev:api` (or `go run ./backend/cmd/dev`) next to `npm run dev`; next.config.mjs
// forwards /api/v1/* to it while developing. On Vercel each file in /api/v1 is its own function.
package main

import (
	"log"
	"net/http"
	"os"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

func main() {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/v1/admin", func(w http.ResponseWriter, r *http.Request) { swl.ServeActions(w, r, swl.AdminActions, true) })
	mux.HandleFunc("/api/v1/builds", func(w http.ResponseWriter, r *http.Request) { swl.ServeActions(w, r, swl.BuildActions, true) })
	mux.HandleFunc("/api/v1/profile", func(w http.ResponseWriter, r *http.Request) { swl.ServeActions(w, r, swl.ProfileActions, false) })
	mux.HandleFunc("/api/v1/login-log", swl.LoginLog)
	mux.HandleFunc("/api/v1/partner-registered", swl.PartnerRegistered)
	mux.HandleFunc("/api/v1/request", swl.WidgetRequest)
	mux.HandleFunc("/api/v1/download", swl.WidgetDownload)
	mux.HandleFunc("/api/v1/preview", swl.WidgetPreview)
	mux.HandleFunc("/api/v1/cleanup-builds", swl.CronCleanupBuilds)
	addr := ":" + envOr("PORT", "8080")
	log.Println("Go backend on", addr)
	log.Fatal(http.ListenAndServe(addr, mux))
}

func envOr(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}
