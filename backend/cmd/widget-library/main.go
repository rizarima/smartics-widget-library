// SmartICS Widget Library as one program: `widget-library` serves the screens and the API.
// Settings come from the environment or from widget-library.env next to the program.
package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/rizarima/smartics-widget-library/backend/server"
	"github.com/rizarima/smartics-widget-library/backend/swl"
	"github.com/rizarima/smartics-widget-library/web"
)

const envFile = "widget-library.env"

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	dirs := []string{filepath.Dir(exe)}
	if wd, err := os.Getwd(); err == nil && wd != dirs[0] {
		dirs = append(dirs, wd)
	}
	for _, d := range dirs {
		p := filepath.Join(d, envFile)
		found, err := server.LoadEnvFile(p)
		if err != nil {
			return err
		}
		if found {
			log.Println("Pengaturan dibaca dari", p)
			break
		}
	}
	server.ApplyAliases()
	if !swl.HasSupabase() {
		log.Printf("Supabase belum diisi di %s: widget tetap tampil, tapi login dan download nonaktif.", envFile)
	}

	addr := net.JoinHostPort(envOr("HOST", "127.0.0.1"), envOr("PORT", "8080"))
	srv := &http.Server{
		Addr: addr,
		Handler: server.New(server.Options{
			PublicURL:  os.Getenv("PUBLIC_URL"),
			TrustProxy: os.Getenv("TRUST_PROXY") == "1",
			Files:      web.Dist(),
		}),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}
	go server.CleanupLoop()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		<-ctx.Done()
		c, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(c)
	}()

	ln, err := net.Listen("tcp", addr)
	if err != nil {
		return err
	}
	cert, key := os.Getenv("TLS_CERT"), os.Getenv("TLS_KEY")
	if cert != "" && key != "" {
		log.Printf("Widget Library jalan di https://%s", addr)
		err = srv.ServeTLS(ln, cert, key)
	} else {
		log.Printf("Widget Library jalan di http://%s", addr)
		err = srv.Serve(ln)
	}
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}

func envOr(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}
