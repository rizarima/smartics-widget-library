package swl

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"sort"
	"strconv"
	"strings"
)

// Row is one database row as loose JSON.
type Row map[string]any

// Str reads a text column ("" when empty or missing).
func (r Row) Str(k string) string {
	if r == nil {
		return ""
	}
	switch v := r[k].(type) {
	case string:
		return v
	case nil:
		return ""
	case float64:
		return strconv.FormatFloat(v, 'f', -1, 64)
	default:
		b, _ := json.Marshal(v)
		return string(b)
	}
}

// User is the signed-in visitor with their profile.
type User struct {
	ID         string `json:"id"`
	Email      string `json:"email"`
	Name       string `json:"name"`
	Company    string `json:"company"`
	Phone      string `json:"phone"`
	Role       string `json:"role"`
	Status     string `json:"status"`
	AvatarPath string `json:"avatarPath"`
	Token      string `json:"-"`
}

// DB acting as this user.
func (u *User) DB() *DB { return UserDB(u.Token) }

// IsAdmin: admin and superadmin.
func (u *User) IsAdmin() bool { return u != nil && IsAdminRole(u.Role) }

// CanDownload: staff always, partners once approved.
func (u *User) CanDownload() bool { return u != nil && (u.Role != "partner" || u.Status == "approved") }

var ErrNotLoggedIn = errors.New("Silakan login dulu.")

// accessToken finds the Supabase session: an "Authorization: Bearer" header first, then the
// sb-<project>-auth-token cookie that @supabase/ssr sets (possibly split into .0, .1, … chunks).
func accessToken(r *http.Request) string {
	if h := r.Header.Get("Authorization"); strings.HasPrefix(h, "Bearer ") {
		return strings.TrimSpace(h[7:])
	}
	chunks := map[string]map[int]string{}
	whole := map[string]string{}
	for _, c := range r.Cookies() {
		if !strings.HasPrefix(c.Name, "sb-") || !strings.Contains(c.Name, "-auth-token") {
			continue
		}
		base, idx, found := strings.Cut(c.Name, "-auth-token")
		base += "-auth-token"
		if !found {
			continue
		}
		if idx == "" {
			whole[base] = c.Value
			continue
		}
		if n, err := strconv.Atoi(strings.TrimPrefix(idx, ".")); err == nil {
			if chunks[base] == nil {
				chunks[base] = map[int]string{}
			}
			chunks[base][n] = c.Value
		}
	}
	for base, parts := range chunks {
		keys := make([]int, 0, len(parts))
		for k := range parts {
			keys = append(keys, k)
		}
		sort.Ints(keys)
		var sb strings.Builder
		for _, k := range keys {
			sb.WriteString(parts[k])
		}
		whole[base] = sb.String()
	}
	for _, v := range whole {
		if t := tokenFromCookie(v); t != "" {
			return t
		}
	}
	return ""
}

func tokenFromCookie(v string) string {
	if s, err := urlUnescape(v); err == nil {
		v = s
	}
	if strings.HasPrefix(v, "base64-") {
		b, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(v[7:], "="))
		if err != nil {
			b, err = base64.StdEncoding.DecodeString(v[7:])
			if err != nil {
				return ""
			}
		}
		v = string(b)
	}
	var s struct {
		AccessToken string `json:"access_token"`
	}
	if json.Unmarshal([]byte(v), &s) == nil && s.AccessToken != "" {
		return s.AccessToken
	}
	var arr []any // older format: [access_token, refresh_token, ...]
	if json.Unmarshal([]byte(v), &arr) == nil && len(arr) > 0 {
		if t, ok := arr[0].(string); ok {
			return t
		}
	}
	return ""
}

// CurrentUser returns the signed-in visitor with their profile, or nil.
func CurrentUser(r *http.Request) *User {
	if !HasSupabase() {
		return nil
	}
	tok := accessToken(r)
	if tok == "" {
		return nil
	}
	au, err := GetAuthUser(tok)
	if err != nil {
		return nil
	}
	db := UserDB(tok)
	p, _ := db.One("profiles", Q{"select": "full_name,company,phone,role,status,avatar_path", "id": Eq(au.ID)})
	meta := func(k string) string { s, _ := au.UserMetadata[k].(string); return s }
	u := &User{ID: au.ID, Email: au.Email, Token: tok, AvatarPath: p.Str("avatar_path")}
	u.Name = firstNonEmpty(p.Str("full_name"), meta("full_name"), au.Email)
	u.Company = firstNonEmpty(p.Str("company"), meta("company"))
	u.Phone = p.Str("phone")
	u.Role = firstNonEmpty(p.Str("role"), "partner")
	if u.Role == "partner" {
		u.Status = firstNonEmpty(p.Str("status"), "pending")
	} else {
		u.Status = "approved"
	}
	return u
}

// RequireAdmin returns the signed-in admin/superadmin or an error.
func RequireAdmin(r *http.Request) (*User, error) {
	u := CurrentUser(r)
	if !u.IsAdmin() {
		return nil, errors.New("Khusus admin")
	}
	return u, nil
}

func firstNonEmpty(s ...string) string {
	for _, x := range s {
		if strings.TrimSpace(x) != "" {
			return x
		}
	}
	return ""
}
