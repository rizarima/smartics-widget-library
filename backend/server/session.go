package server

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

// The login lives in cookies page scripts cannot read (HttpOnly).
const (
	accessCookie   = "swl_at"
	refreshCookie  = "swl_rt"
	verifierCookie = "swl_pkce"
	sessionAge     = 30 * 24 * time.Hour
)

func setCookie(w http.ResponseWriter, r *http.Request, name, value string, age time.Duration) {
	c := &http.Cookie{Name: name, Value: value, Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode, MaxAge: int(age.Seconds()), Secure: strings.HasPrefix(swl.Origin(r), "https://")}
	if value == "" {
		c.MaxAge = -1
	}
	http.SetCookie(w, c)
}

func startSession(w http.ResponseWriter, r *http.Request, ss *swl.Session) {
	setCookie(w, r, accessCookie, ss.AccessToken, sessionAge)
	setCookie(w, r, refreshCookie, ss.RefreshToken, sessionAge)
}

func endSession(w http.ResponseWriter, r *http.Request) {
	setCookie(w, r, accessCookie, "", 0)
	setCookie(w, r, refreshCookie, "", 0)
}

func cookie(r *http.Request, name string) string {
	c, err := r.Cookie(name)
	if err != nil {
		return ""
	}
	return c.Value
}

// expiresSoon reads the expiry time in a JWT. It does not check the signature: Supabase does
// that on every call, this only decides when to ask for a new token.
func expiresSoon(token string) bool {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return true
	}
	b, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return true
	}
	var c struct {
		Exp int64 `json:"exp"`
	}
	return json.Unmarshal(b, &c) != nil || time.Now().Add(30*time.Second).Unix() >= c.Exp
}

// attachSession passes the login cookie on as a bearer token, renewing it first when it is about to expire.
func (s *server) attachSession(w http.ResponseWriter, r *http.Request) {
	at, rt := cookie(r, accessCookie), cookie(r, refreshCookie)
	if !swl.HasSupabase() || (at == "" && rt == "") {
		return
	}
	if rt != "" && expiresSoon(at) {
		ss, err := s.refresh.get(rt)
		var denied *swl.APIError
		switch {
		case err == nil:
			at = ss.AccessToken
			startSession(w, r, ss)
		case errors.As(err, &denied) && denied.Status < 500 && denied.Status != http.StatusTooManyRequests:
			endSession(w, r) // the login has ended
			return
		default: // Supabase unreachable: keep the cookies and try again on the next request
			log.Println("perpanjang sesi:", err)
			return
		}
	}
	r.Header.Set("Authorization", "Bearer "+at)
}

// refresher makes sure one refresh token is used once: a page sends several requests at the same
// time, and a second use of the same token would end the login.
type refresher struct {
	mu   sync.Mutex
	jobs map[string]*refreshJob
}

type refreshJob struct {
	once sync.Once
	at   time.Time
	ss   *swl.Session
	err  error
}

func (f *refresher) get(rt string) (*swl.Session, error) {
	f.mu.Lock()
	if f.jobs == nil {
		f.jobs = map[string]*refreshJob{}
	}
	for k, j := range f.jobs {
		if time.Since(j.at) > time.Minute {
			delete(f.jobs, k)
		}
	}
	j := f.jobs[rt]
	if j == nil {
		j = &refreshJob{at: time.Now()}
		f.jobs[rt] = j
	}
	f.mu.Unlock()
	j.once.Do(func() { j.ss, j.err = swl.RefreshSession(rt) })
	if j.err != nil {
		f.mu.Lock()
		if f.jobs[rt] == j {
			delete(f.jobs, rt)
		}
		f.mu.Unlock()
	}
	return j.ss, j.err
}

// limiter slows down password guessing: at most maxFails wrong logins per key in failWindow.
type limiter struct {
	mu    sync.Mutex
	fails map[string][]time.Time
}

const (
	maxFails   = 10
	failWindow = 10 * time.Minute
)

func recent(ts []time.Time) []time.Time {
	for len(ts) > 0 && time.Since(ts[0]) > failWindow {
		ts = ts[1:]
	}
	return ts
}

func (l *limiter) blocked(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(recent(l.fails[key])) >= maxFails
}

func (l *limiter) fail(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.fails == nil {
		l.fails = map[string][]time.Time{}
	}
	for k, ts := range l.fails {
		if ts = recent(ts); len(ts) == 0 {
			delete(l.fails, k)
		} else {
			l.fails[k] = ts
		}
	}
	l.fails[key] = append(l.fails[key], time.Now())
}

func (s *server) clientIP(r *http.Request) string {
	if s.TrustProxy {
		// the last entry is the one our own proxy added
		if xs := strings.Split(r.Header.Get("X-Forwarded-For"), ","); strings.TrimSpace(xs[len(xs)-1]) != "" {
			return strings.TrimSpace(xs[len(xs)-1])
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// login checks a password, with the guess limit applied.
func (s *server) login(r *http.Request, email, password string) (*swl.Session, error) {
	key := s.clientIP(r) + " " + strings.ToLower(email)
	if s.logins.blocked(key) {
		return nil, errors.New("Terlalu banyak percobaan login. Coba lagi 10 menit lagi.")
	}
	ss, err := swl.PasswordLogin(email, password)
	var denied *swl.APIError
	if errors.As(err, &denied) && denied.Status == http.StatusBadRequest {
		s.logins.fail(key)
	}
	return ss, err
}

// session tells the front end who is signed in.
func (s *server) session(w http.ResponseWriter, r *http.Request) {
	u := swl.CurrentUser(r)
	out := map[string]any{"ok": true, "hasDb": swl.HasSupabase(), "user": nil}
	if u != nil {
		out["user"] = map[string]any{
			"id": u.ID, "email": u.Email, "name": u.Name, "company": u.Company, "phone": u.Phone,
			"role": u.Role, "status": u.Status, "avatar": swl.PublicImageURL(u.AvatarPath), "canDownload": u.CanDownload(),
		}
	}
	swl.JSON(w, http.StatusOK, out)
}

// newVerifier makes the secret (and its hash) that ties a confirmation link to this browser.
func newVerifier() (verifier, challenge string) {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	verifier = base64.RawURLEncoding.EncodeToString(b)
	h := sha256.Sum256([]byte(verifier))
	return verifier, base64.RawURLEncoding.EncodeToString(h[:])
}

func callbackURL(r *http.Request, next string) string {
	return swl.Origin(r) + "/auth/callback?next=" + url.QueryEscape(safeNext(next))
}

// safeNext only allows addresses on this site.
func safeNext(next string) string {
	if !strings.HasPrefix(next, "/") || strings.HasPrefix(next, "//") || strings.ContainsAny(next, "\\\r\n\t") {
		return "/"
	}
	return next
}

// auth: POST {action: login|register|logout|email|password, ...}
func (s *server) auth(w http.ResponseWriter, r *http.Request) {
	a, err := swl.ReadArgs(r)
	if err != nil {
		swl.Result(w, nil, err)
		return
	}
	if !swl.HasSupabase() {
		swl.Result(w, nil, errors.New("Login belum aktif: database belum dihubungkan."))
		return
	}
	out := map[string]any{}
	switch a.Str("action") {
	case "login":
		var ss *swl.Session
		if ss, err = s.login(r, strings.TrimSpace(a.Str("email")), a.Str("password")); err == nil {
			startSession(w, r, ss)
		}
	case "register":
		var ss *swl.Session
		verifier, challenge := newVerifier()
		meta := map[string]any{"full_name": a.Str("full_name"), "company": a.Str("company"), "phone": a.Str("phone")}
		ss, err = swl.SignUp(strings.TrimSpace(a.Str("email")), a.Str("password"), meta, callbackURL(r, a.Str("next")), challenge)
		if err == nil && ss != nil {
			startSession(w, r, ss)
		} else if err == nil {
			setCookie(w, r, verifierCookie, verifier, 24*time.Hour)
		}
		out["signedIn"] = ss != nil
	case "logout":
		if u := swl.CurrentUser(r); u != nil {
			if e := swl.SignOut(u.Token); e != nil {
				log.Println("logout:", e)
			}
		}
		endSession(w, r)
	case "email":
		u := swl.CurrentUser(r)
		if u == nil {
			err = swl.ErrNotLoggedIn
			break
		}
		verifier, challenge := newVerifier()
		var pending bool
		if pending, err = swl.UpdateEmail(u.Token, strings.TrimSpace(a.Str("email")), callbackURL(r, "/profil"), challenge); err == nil {
			setCookie(w, r, verifierCookie, verifier, 24*time.Hour)
		}
		out["pending"] = pending
	case "password":
		u := swl.CurrentUser(r)
		if u == nil {
			err = swl.ErrNotLoggedIn
			break
		}
		// the current password is checked by signing in with it
		var ss *swl.Session
		if ss, err = s.login(r, u.Email, a.Str("current")); err != nil {
			break
		}
		if err = swl.UpdatePassword(ss.AccessToken, a.Str("password")); err == nil {
			startSession(w, r, ss)
		}
	default:
		err = errors.New("aksi tidak dikenal")
	}
	swl.Result(w, out, err)
}

// authCallback: the link in a confirmation email.
func (s *server) authCallback(w http.ResponseWriter, r *http.Request) {
	next, code := safeNext(r.URL.Query().Get("next")), r.URL.Query().Get("code")
	verifier := cookie(r, verifierCookie)
	if code == "" || verifier == "" || !swl.HasSupabase() {
		// opened in another browser: the address is confirmed, the visitor only has to sign in
		http.Redirect(w, r, "/login?next="+url.QueryEscape(next), http.StatusSeeOther)
		return
	}
	setCookie(w, r, verifierCookie, "", 0)
	ss, err := swl.ExchangeCode(code, verifier)
	if err != nil {
		log.Println("konfirmasi email:", err)
		http.Redirect(w, r, "/login?next="+url.QueryEscape(next), http.StatusSeeOther)
		return
	}
	startSession(w, r, ss)
	// after an email change the profile keeps a copy of the new login email
	if _, err := swl.UserDB(ss.AccessToken).Update("profiles", swl.Q{"id": swl.Eq(ss.User.ID)}, swl.Row{"email": ss.User.Email}); err != nil {
		log.Println("email profil:", err)
	}
	http.Redirect(w, r, next, http.StatusSeeOther)
}
