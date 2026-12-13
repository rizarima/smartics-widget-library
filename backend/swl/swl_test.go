package swl

import (
	"encoding/base64"
	"net/http"
	"testing"
)

// values produced by the old Node.js implementation, so builds made before the move to Go still verify
func TestWatermarkCompatibleWithNode(t *testing.T) {
	t.Setenv("WATERMARK_SECRET", "test-secret")
	const node = "U1dMLTI2MTExNS1BOUY4QjJDLjU0NDQ0OTMyODFjOWE2ZjYwNzli"
	if got := SignWatermark("SWL-261115-A9F8B2C"); got != node {
		t.Fatalf("SignWatermark = %s, want %s", got, node)
	}
	if id := VerifyWatermark(node); id != "SWL-261115-A9F8B2C" {
		t.Fatalf("VerifyWatermark = %q", id)
	}
	if VerifyWatermark(node[:len(node)-2]+"xx") != "" {
		t.Fatal("tampered token must not verify")
	}
}

func TestWatermarkRoundTrip(t *testing.T) {
	t.Setenv("WATERMARK_SECRET", "s")
	svg := "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"100\">\n  <!-- note -->\n  <g>  x\t</g>\n</svg>"
	out := WatermarkSvg(svg, "SWL-1")
	if VerifyWatermark(ExtractWatermarkToken(out)) != "SWL-1" {
		t.Fatalf("watermark lost: %s", out)
	}
	if got := MinifySvg("<svg a=\"1\">\n  <!-- c -->\n  <g>  x\t</g>\n</svg>"); got != `<svg a="1"><g> x</g></svg>` {
		t.Fatalf("MinifySvg = %q", got) // same as the Node version
	}
}

func TestShardKeyMatchesWebsite(t *testing.T) {
	for slug, want := range map[string]int{"windturbine-1": 11, "tank-level-a": 5, "boiler": 13} {
		if got := shardKey(slug); got != want {
			t.Errorf("shardKey(%s) = %d, want %d", slug, got, want)
		}
	}
}

func TestBundledData(t *testing.T) {
	t.Setenv("SWL_DATA_DIR", "../../data")
	if BundledWidget("windturbine-1") == nil {
		t.Fatal("windturbine-1 missing from widgets.json")
	}
	if BundledSvg("windturbine-1") == "" {
		t.Fatal("windturbine-1 svg missing from shards")
	}
	if len(SampleContent("packages")) == 0 {
		t.Fatal("no sample packages")
	}
}

func TestAccessTokenFromSupabaseCookie(t *testing.T) {
	session := `{"access_token":"abc.def.ghi","refresh_token":"r"}`
	enc := "base64-" + base64.RawURLEncoding.EncodeToString([]byte(session))
	r, _ := http.NewRequest("GET", "/", nil)
	r.AddCookie(&http.Cookie{Name: "sb-proj-auth-token.0", Value: enc[:20]})
	r.AddCookie(&http.Cookie{Name: "sb-proj-auth-token.1", Value: enc[20:]})
	if got := accessToken(r); got != "abc.def.ghi" {
		t.Fatalf("chunked cookie: got %q", got)
	}
	r2, _ := http.NewRequest("GET", "/", nil)
	r2.Header.Set("Authorization", "Bearer xyz")
	if got := accessToken(r2); got != "xyz" {
		t.Fatalf("bearer: got %q", got)
	}
}

func TestRoleRules(t *testing.T) {
	admin := &User{Role: "admin"}
	if CanManageAccount(admin, "superadmin") || !CanManageAccount(admin, "partner") {
		t.Fatal("admin may manage members/partners only")
	}
	if canAssign("admin", "admin") || !canAssign("superadmin", "admin") {
		t.Fatal("assignable roles wrong")
	}
}

func TestDiff(t *testing.T) {
	d := Diff(Row{"a": "x", "b": float64(1)}, map[string]any{"a": "y", "b": 1, "c": nil}, "c")
	if len(d) != 1 || d["a"] == nil {
		t.Fatalf("Diff = %v", d)
	}
}

// The bundled data must come from the embedded files, not the working directory:
// on Vercel the data/ folder is not next to the function binary.
func TestBundledDataEmbedded(t *testing.T) {
	t.Setenv("SWL_DATA_DIR", "")
	if BundledWidget("conveyor") == nil || BundledSvg("conveyor") == "" {
		t.Fatal("conveyor not found in embedded data")
	}
	if len(SampleContent("news")) == 0 {
		t.Fatal("no embedded sample news")
	}
}
