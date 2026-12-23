package swl

import (
	"encoding/json"
	"errors"
	"net/url"
)

// Session is a login session as Supabase Auth returns it.
type Session struct {
	AccessToken  string   `json:"access_token"`
	RefreshToken string   `json:"refresh_token"`
	User         AuthUser `json:"user"`
}

func authCall(method, path, token string, body, out any) error {
	data, _, err := UserDB(token).do(method, "/auth/v1/"+path, body, nil)
	if err != nil {
		return err
	}
	if out == nil || len(data) == 0 {
		return nil
	}
	return json.Unmarshal(data, out)
}

func grant(kind string, body map[string]any) (*Session, error) {
	var s Session
	if err := authCall("POST", "token?grant_type="+kind, anonKey(), body, &s); err != nil {
		return nil, err
	}
	if s.AccessToken == "" {
		return nil, errors.New("sesi tidak valid")
	}
	return &s, nil
}

// PasswordLogin signs in with email and password.
func PasswordLogin(email, password string) (*Session, error) {
	return grant("password", map[string]any{"email": email, "password": password})
}

// RefreshSession trades a refresh token for a new session (the old token stops working).
func RefreshSession(refreshToken string) (*Session, error) {
	return grant("refresh_token", map[string]any{"refresh_token": refreshToken})
}

// ExchangeCode finishes a confirmation link; verifier is the secret kept in the visitor's browser (PKCE).
func ExchangeCode(code, verifier string) (*Session, error) {
	return grant("pkce", map[string]any{"auth_code": code, "code_verifier": verifier})
}

func redirectQuery(redirectTo string) string {
	return "?redirect_to=" + url.QueryEscape(redirectTo)
}

// SignUp makes a new account. The session is nil when the email must be confirmed first.
func SignUp(email, password string, meta map[string]any, redirectTo, challenge string) (*Session, error) {
	var s Session
	err := authCall("POST", "signup"+redirectQuery(redirectTo), anonKey(), map[string]any{
		"email": email, "password": password, "data": meta,
		"code_challenge": challenge, "code_challenge_method": "s256",
	}, &s)
	if err != nil || s.AccessToken == "" {
		return nil, err
	}
	return &s, nil
}

// UpdateEmail asks for a new login email; pending is true while it waits for confirmation.
func UpdateEmail(token, email, redirectTo, challenge string) (pending bool, err error) {
	var u struct {
		Email    string `json:"email"`
		NewEmail string `json:"new_email"`
	}
	err = authCall("PUT", "user"+redirectQuery(redirectTo), token, map[string]any{
		"email": email, "code_challenge": challenge, "code_challenge_method": "s256",
	}, &u)
	return u.NewEmail != "" || u.Email != email, err
}

// UpdatePassword changes the signed-in user's password.
func UpdatePassword(token, password string) error {
	return authCall("PUT", "user", token, map[string]any{"password": password}, nil)
}

// SignOut ends this session.
func SignOut(token string) error {
	return authCall("POST", "logout?scope=local", token, nil, nil)
}
