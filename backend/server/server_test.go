package server

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"testing/fstest"
	"time"
)

var front = fstest.MapFS{
	"index.html":        {Data: []byte("<html>app</html>")},
	"assets/app-1.js":   {Data: []byte("1")},
	"previews/amps.svg": {Data: []byte("<svg/>")},
}

func call(h http.Handler, method, target string, header http.Header, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, target, strings.NewReader(body))
	for k, v := range header {
		r.Header[k] = v
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func noSupabase(t *testing.T) {
	t.Setenv("NEXT_PUBLIC_SUPABASE_URL", "")
	t.Setenv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "")
}

func token(exp time.Time) string {
	return "e30." + base64.RawURLEncoding.EncodeToString([]byte(fmt.Sprintf(`{"exp":%d}`, exp.Unix()))) + ".s"
}

func TestStaticAndRoutes(t *testing.T) {
	noSupabase(t)
	h := New(Options{Files: front})
	for path, want := range map[string]struct {
		code int
		text string
	}{
		"/":                             {200, "app"},
		"/widgets/conveyor":             {200, "app"},
		"/assets/app-1.js":              {200, "1"},
		"/assets/old.js":                {404, ""},
		"/previews/none.svg":            {404, ""},
		"/api/v1/none":                  {404, "tidak dikenal"},
		"/api/v1/widget?slug=conveyor":  {200, `"svg"`},
		"/api/v1/widget?slug=none":      {404, ""},
		"/api/v1/content-item?type=x":   {404, ""},
		"/api/v1/widgets?page=99999999": {200, `"items":[]`},
	} {
		if w := call(h, "GET", path, nil, ""); w.Code != want.code || !strings.Contains(w.Body.String(), want.text) {
			t.Errorf("%s: %d %.80s", path, w.Code, w.Body)
		}
	}
	for name := range adminPages {
		if w := call(h, "GET", "/api/v1/admin/"+name, nil, ""); w.Code != http.StatusForbidden {
			t.Errorf("admin/%s without login: %d", name, w.Code)
		}
	}
}

func TestWritesFromOtherSitesAreRefused(t *testing.T) {
	noSupabase(t)
	h := New(Options{Files: front})
	for _, c := range []struct {
		header http.Header
		code   int
	}{
		{http.Header{"Sec-Fetch-Site": {"cross-site"}}, 403},
		{http.Header{"Origin": {"https://evil.example"}}, 403},
		{http.Header{"Origin": {"http://example.com"}}, 200},
		{http.Header{"Sec-Fetch-Site": {"same-origin"}}, 200},
	} {
		if w := call(h, "POST", "http://example.com/api/v1/request", c.header, "{}"); w.Code != c.code {
			t.Errorf("%v: %d, want %d", c.header, w.Code, c.code)
		}
	}
}

func TestSafeNext(t *testing.T) {
	for in, want := range map[string]string{"/admin?x=1": "/admin?x=1", "//evil.com": "/", `/\evil.com`: "/", "https://evil.com": "/", "": "/", "/a\r\nb": "/"} {
		if got := safeNext(in); got != want {
			t.Errorf("safeNext(%q) = %q", in, got)
		}
	}
}

// requests sent together with an expired login must use the refresh token only once
func TestRefreshOnce(t *testing.T) {
	var refreshes atomic.Int32
	fresh := token(time.Now().Add(time.Hour))
	sb := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/auth/v1/token":
			refreshes.Add(1)
			time.Sleep(20 * time.Millisecond)
			_ = json.NewEncoder(w).Encode(map[string]any{"access_token": fresh, "refresh_token": "new"})
		case r.Header.Get("Authorization") != "Bearer "+fresh:
			w.WriteHeader(http.StatusUnauthorized)
		case r.URL.Path == "/auth/v1/user":
			_, _ = w.Write([]byte(`{"id":"u1","email":"a@x.id"}`))
		default:
			_, _ = w.Write([]byte(`[{"full_name":"A","role":"admin"}]`))
		}
	}))
	defer sb.Close()
	t.Setenv("NEXT_PUBLIC_SUPABASE_URL", sb.URL)
	t.Setenv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon")
	h := New(Options{Files: front})
	old := http.Header{"Cookie": {"swl_at=" + token(time.Now().Add(-time.Minute)) + "; swl_rt=old"}}
	var wg sync.WaitGroup
	for range [6]int{} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			w := call(h, "GET", "/api/v1/session", old, "")
			if !strings.Contains(w.Body.String(), `"role":"admin"`) || !strings.Contains(strings.Join(w.Header()["Set-Cookie"], ""), "swl_rt=new") {
				t.Errorf("session: %s %v", w.Body, w.Header())
			}
		}()
	}
	wg.Wait()
	if n := refreshes.Load(); n != 1 {
		t.Errorf("refreshed %d times", n)
	}
}

func TestLoginLimit(t *testing.T) {
	var l limiter
	for range [maxFails]int{} {
		if l.blocked("a") {
			t.Fatal("blocked too early")
		}
		l.fail("a")
	}
	if !l.blocked("a") || l.blocked("b") {
		t.Fatal("limit must apply to this key only")
	}
}

func TestLoadEnvFile(t *testing.T) {
	p := filepath.Join(t.TempDir(), "x.env")
	if found, err := LoadEnvFile(p); found || err != nil {
		t.Fatal(found, err)
	}
	t.Setenv("SWL_T1", "")
	t.Setenv("SWL_T2", "keep")
	if err := os.WriteFile(p, []byte("\ufeffSWL_T1=\"a=b\"\r\n# note\r\nSWL_T2=other\r\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadEnvFile(p); err != nil || os.Getenv("SWL_T1") != "a=b" || os.Getenv("SWL_T2") != "keep" {
		t.Fatalf("%v %q %q", err, os.Getenv("SWL_T1"), os.Getenv("SWL_T2"))
	}
}
