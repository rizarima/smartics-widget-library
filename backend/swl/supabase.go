// Package swl is the Go backend of SmartICS Widget Library. The handlers in /api/v1 (Vercel Go
// Functions) use it to talk to Supabase (PostgREST, Storage and Auth) over plain HTTP.
package swl

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

var httpClient = &http.Client{Timeout: 25 * time.Second}

func supabaseURL() string { return strings.TrimRight(os.Getenv("NEXT_PUBLIC_SUPABASE_URL"), "/") }
func anonKey() string     { return os.Getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY") }

// AnonKey is the public key: reads with it see what every visitor may see.
func AnonKey() string { return anonKey() }

func serviceKey() string { return os.Getenv("SUPABASE_SERVICE_ROLE_KEY") }

// HasSupabase is false when the database is not connected (the site then runs on bundled data only).
func HasSupabase() bool { return supabaseURL() != "" && anonKey() != "" }

// HasServiceKey: creating/deleting login accounts and the cron cleanup need the service-role key.
func HasServiceKey() bool { return serviceKey() != "" }

// DB is a Supabase client acting either as a signed-in user (RLS applies) or with the service role.
type DB struct {
	token  string // bearer token sent to Supabase
	apikey string
}

// UserDB acts as the signed-in user, so the database policies decide what is allowed.
func UserDB(accessToken string) *DB { return &DB{token: accessToken, apikey: anonKey()} }

// AdminDB uses the service-role key; only for actions that need it (user accounts, cron).
func AdminDB() (*DB, error) {
	if !HasServiceKey() {
		return nil, errors.New("SUPABASE_SERVICE_ROLE_KEY belum diisi di pengaturan server, jadi user belum bisa ditambah dari sini.")
	}
	return &DB{token: serviceKey(), apikey: serviceKey()}, nil
}

// APIError carries the message Supabase returned.
type APIError struct {
	Status  int
	Message string
}

func (e *APIError) Error() string { return e.Message }

func (db *DB) do(method, path string, body any, extra http.Header) ([]byte, http.Header, error) {
	var rdr io.Reader
	contentType := "application/json"
	switch b := body.(type) {
	case nil:
	case []byte:
		rdr = bytes.NewReader(b)
		contentType = ""
	case rawBody:
		rdr = bytes.NewReader(b.data)
		contentType = b.contentType
	default:
		j, err := json.Marshal(b)
		if err != nil {
			return nil, nil, err
		}
		rdr = bytes.NewReader(j)
	}
	req, err := http.NewRequest(method, supabaseURL()+path, rdr)
	if err != nil {
		return nil, nil, err
	}
	req.Header.Set("apikey", db.apikey)
	req.Header.Set("Authorization", "Bearer "+db.token)
	if rdr != nil && contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	for k, v := range extra {
		req.Header[k] = v
	}
	res, err := httpClient.Do(req)
	if err != nil {
		return nil, nil, err
	}
	defer res.Body.Close()
	data, _ := io.ReadAll(res.Body)
	if res.StatusCode >= 300 {
		return nil, res.Header, &APIError{Status: res.StatusCode, Message: errMessage(data, res.Status)}
	}
	return data, res.Header, nil
}

type rawBody struct {
	data        []byte
	contentType string
}

func errMessage(data []byte, fallback string) string {
	var m map[string]any
	if json.Unmarshal(data, &m) == nil {
		for _, k := range []string{"message", "msg", "error_description", "error"} {
			if s, ok := m[k].(string); ok && s != "" {
				return s
			}
		}
	}
	if len(data) > 0 && len(data) < 300 {
		return string(data)
	}
	return fallback
}

// ---------- PostgREST ----------

// Q builds a PostgREST query string, e.g. Q{"select": "id,name", "id": "eq.5"}.
type Q map[string]string

func (q Q) encode() string {
	v := url.Values{}
	for k, s := range q {
		v.Set(k, s)
	}
	return v.Encode()
}

// Eq is the PostgREST filter value for "column = v".
func Eq(v any) string { return "eq." + fmt.Sprint(v) }

// Select runs GET /rest/v1/<table>?<q> and decodes the rows into out (a pointer to a slice).
func (db *DB) Select(table string, q Q, out any) error {
	data, _, err := db.do("GET", "/rest/v1/"+table+"?"+q.encode(), nil, nil)
	if err != nil {
		return err
	}
	return json.Unmarshal(data, out)
}

// One returns the first matching row, or nil when there is none.
func (db *DB) One(table string, q Q) (Row, error) {
	q["limit"] = "1"
	var rows []Row
	if err := db.Select(table, q, &rows); err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, nil
	}
	return rows[0], nil
}

// Count returns the exact number of rows matching q.
func (db *DB) Count(table string, q Q) (int, error) {
	q["select"] = "id"
	q["limit"] = "0"
	_, h, err := db.do("GET", "/rest/v1/"+table+"?"+q.encode(), nil, http.Header{"Prefer": {"count=exact"}})
	if err != nil {
		return 0, err
	}
	return totalOf(h), nil
}

// SelectCount is Select plus the exact number of rows that match without limit/offset.
func (db *DB) SelectCount(table string, q Q, out any) (int, error) {
	data, h, err := db.do("GET", "/rest/v1/"+table+"?"+q.encode(), nil, http.Header{"Prefer": {"count=exact"}})
	if err != nil {
		return 0, err
	}
	return totalOf(h), json.Unmarshal(data, out)
}

// totalOf reads the total from a Content-Range header: "0-0/12" or "*/12".
func totalOf(h http.Header) int {
	var n int
	cr := h.Get("Content-Range")
	if i := strings.LastIndex(cr, "/"); i >= 0 {
		fmt.Sscan(cr[i+1:], &n)
	}
	return n
}

// Insert adds one row or a slice of rows and returns what the database stored.
func (db *DB) Insert(table string, rows any) ([]Row, error) {
	return db.write("POST", "/rest/v1/"+table, rows, "return=representation")
}

// InsertQuiet inserts without reading the row back, for log tables whose SELECT policy
// is admin-only (return=representation would then fail with an RLS error).
func (db *DB) InsertQuiet(table string, rows any) error {
	_, err := db.write("POST", "/rest/v1/"+table, rows, "return=minimal")
	return err
}

// Upsert inserts or replaces by primary key.
func (db *DB) Upsert(table string, rows any) ([]Row, error) {
	return db.write("POST", "/rest/v1/"+table, rows, "return=representation,resolution=merge-duplicates")
}

// Update changes the rows matching q.
func (db *DB) Update(table string, q Q, patch any) ([]Row, error) {
	return db.write("PATCH", "/rest/v1/"+table+"?"+q.encode(), patch, "return=representation")
}

// Delete removes the rows matching q.
func (db *DB) Delete(table string, q Q) error {
	_, _, err := db.do("DELETE", "/rest/v1/"+table+"?"+q.encode(), nil, nil)
	return err
}

func (db *DB) write(method, path string, body any, prefer string) ([]Row, error) {
	data, _, err := db.do(method, path, body, http.Header{"Prefer": {prefer}})
	if err != nil {
		return nil, err
	}
	var rows []Row
	if len(bytes.TrimSpace(data)) > 0 {
		_ = json.Unmarshal(data, &rows)
	}
	return rows, nil
}

// ---------- Storage ----------

func objectPath(p string) string {
	parts := strings.Split(p, "/")
	for i, s := range parts {
		parts[i] = url.PathEscape(s)
	}
	return strings.Join(parts, "/")
}

// Upload stores a file in a bucket (overwriting it when upsert is true).
func (db *DB) Upload(bucket, path string, data []byte, contentType string, upsert bool) error {
	h := http.Header{"x-upsert": {fmt.Sprint(upsert)}, "Cache-Control": {"max-age=3600"}}
	_, _, err := db.do("POST", "/storage/v1/object/"+bucket+"/"+objectPath(path), rawBody{data, contentType}, h)
	return err
}

// Download reads a file from a bucket.
func (db *DB) Download(bucket, path string) ([]byte, error) {
	data, _, err := db.do("GET", "/storage/v1/object/"+bucket+"/"+objectPath(path), nil, nil)
	return data, err
}

// Remove deletes files from a bucket; missing files are ignored by Supabase.
func (db *DB) Remove(bucket string, paths []string) error {
	if len(paths) == 0 {
		return nil
	}
	_, _, err := db.do("DELETE", "/storage/v1/object/"+bucket, map[string]any{"prefixes": paths}, nil)
	return err
}

// SignedURL is a time-limited download link for a file in a private bucket.
func (db *DB) SignedURL(bucket, path string, seconds int) (string, error) {
	data, _, err := db.do("POST", "/storage/v1/object/sign/"+bucket+"/"+objectPath(path), map[string]any{"expiresIn": seconds}, nil)
	if err != nil {
		return "", err
	}
	var r struct {
		SignedURL string `json:"signedURL"`
	}
	if err := json.Unmarshal(data, &r); err != nil || r.SignedURL == "" {
		return "", errors.New("signed URL kosong")
	}
	return supabaseURL() + "/storage/v1" + r.SignedURL, nil
}

// PublicImageURL is the public link of a file in the "images" bucket.
func PublicImageURL(path string) string {
	if path == "" {
		return ""
	}
	return supabaseURL() + "/storage/v1/object/public/" + ImageBucket + "/" + objectPath(path)
}

// ---------- Auth ----------

// AuthUser is the login account as Supabase Auth returns it.
type AuthUser struct {
	ID           string         `json:"id"`
	Email        string         `json:"email"`
	UserMetadata map[string]any `json:"user_metadata"`
}

// GetAuthUser checks an access token with Supabase Auth and returns its account.
func GetAuthUser(accessToken string) (*AuthUser, error) {
	db := UserDB(accessToken)
	data, _, err := db.do("GET", "/auth/v1/user", nil, nil)
	if err != nil {
		return nil, err
	}
	var u AuthUser
	if err := json.Unmarshal(data, &u); err != nil || u.ID == "" {
		return nil, errors.New("sesi tidak valid")
	}
	return &u, nil
}

// AdminCreateUser makes a confirmed login account (service role).
func (db *DB) AdminCreateUser(email, password string, meta map[string]any) (*AuthUser, error) {
	data, _, err := db.do("POST", "/auth/v1/admin/users", map[string]any{"email": email, "password": password, "email_confirm": true, "user_metadata": meta}, nil)
	if err != nil {
		return nil, err
	}
	var u AuthUser
	if err := json.Unmarshal(data, &u); err != nil {
		return nil, err
	}
	return &u, nil
}

// AdminUpdateUser changes a login account, e.g. {"password": "..."} (service role).
func (db *DB) AdminUpdateUser(id string, patch map[string]any) error {
	_, _, err := db.do("PUT", "/auth/v1/admin/users/"+url.PathEscape(id), patch, nil)
	return err
}

// AdminDeleteUser removes a login account (service role); the profile row goes with it.
func (db *DB) AdminDeleteUser(id string) error {
	_, _, err := db.do("DELETE", "/auth/v1/admin/users/"+url.PathEscape(id), nil, nil)
	return err
}
