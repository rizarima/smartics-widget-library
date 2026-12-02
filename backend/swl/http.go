package swl

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
)

// Args is the JSON body of an action call: {"action": "...", ...arguments}.
type Args map[string]any

func (a Args) Str(k string) string {
	switch v := a[k].(type) {
	case string:
		return v
	case nil:
		return ""
	default:
		return fmt.Sprint(v)
	}
}

func (a Args) Map(k string) Args {
	if m, ok := a[k].(map[string]any); ok {
		return m
	}
	return Args{}
}

// ReadArgs decodes the request body (at most 20 MB, for uploaded widget SVGs).
func ReadArgs(r *http.Request) (Args, error) {
	var a Args
	body, err := io.ReadAll(io.LimitReader(r.Body, 20<<20))
	if err != nil {
		return nil, err
	}
	if len(body) == 0 {
		return Args{}, nil
	}
	if err := json.Unmarshal(body, &a); err != nil {
		return nil, fmt.Errorf("JSON tidak valid: %w", err)
	}
	return a, nil
}

// JSON writes a JSON response.
func JSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// Result answers {ok: true, ...data} or {ok: false, error}; actions always reply 200 so the
// browser code can show the error text, like the old server actions did.
func Result(w http.ResponseWriter, data map[string]any, err error) {
	if err != nil {
		JSON(w, http.StatusOK, map[string]any{"ok": false, "error": err.Error()})
		return
	}
	out := map[string]any{"ok": true}
	for k, v := range data {
		out[k] = v
	}
	JSON(w, http.StatusOK, out)
}

// OnlyPost rejects other methods; returns false when the response was already written.
func OnlyPost(w http.ResponseWriter, r *http.Request) bool {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", "POST")
		JSON(w, http.StatusMethodNotAllowed, map[string]any{"ok": false, "error": "method not allowed"})
		return false
	}
	return true
}

// Origin is the site's own address, e.g. https://example.vercel.app.
func Origin(r *http.Request) string {
	proto := r.Header.Get("X-Forwarded-Proto")
	if proto == "" {
		proto = "http"
		if r.TLS != nil {
			proto = "https"
		}
	}
	host := r.Header.Get("X-Forwarded-Host")
	if host == "" {
		host = r.Host
	}
	return proto + "://" + host
}

// Geo: country and city of the visitor from Vercel's headers (empty outside Vercel).
func Geo(r *http.Request) (country, city any) {
	if c := r.Header.Get("X-Vercel-Ip-Country"); c != "" {
		country = c
	}
	if c := r.Header.Get("X-Vercel-Ip-City"); c != "" {
		if s, err := url.QueryUnescape(c); err == nil {
			c = s
		}
		city = c
	}
	return
}

func urlUnescape(s string) (string, error) { return url.QueryUnescape(s) }
