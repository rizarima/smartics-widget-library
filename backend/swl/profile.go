package swl

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
)

// ProfileActions are the calls behind POST /api/v1/profile (the /profil page, any signed-in user).
var ProfileActions = map[string]func(r *http.Request, me *User, a Args) (map[string]any, error){
	"updateProfile":    updateProfile,
	"setAvatar":        setAvatar,
	"removeAvatar":     removeAvatar,
	"logAccountChange": logAccountChange,
}

func orNil(s string) any {
	if s = strings.TrimSpace(s); s == "" {
		return nil
	}
	return s
}

func updateProfile(_ *http.Request, u *User, a Args) (map[string]any, error) {
	f := a.Map("profile")
	name := strings.TrimSpace(f.Str("full_name"))
	if name == "" {
		return nil, errors.New("Nama wajib diisi.")
	}
	row := Row{"full_name": name, "company": orNil(f.Str("company")), "phone": orNil(f.Str("phone"))}
	db := u.DB()
	if _, err := db.Update("profiles", Q{"id": Eq(u.ID)}, row); err != nil {
		return nil, err
	}
	Audit(db, u, "profile.update", "profile", u.ID, name, Diff(Row{"full_name": u.Name, "company": orNil(u.Company), "phone": orNil(u.Phone)}, row))
	return nil, nil
}

// path: the photo the browser just uploaded to avatar/<user id>/...
func setAvatar(_ *http.Request, u *User, a Args) (map[string]any, error) {
	path := a.Str("path")
	if !strings.HasPrefix(path, fmt.Sprintf("avatar/%s/", u.ID)) || strings.Contains(path, "..") {
		return nil, errors.New("Lokasi foto tidak valid.")
	}
	db := u.DB()
	if _, err := db.Update("profiles", Q{"id": Eq(u.ID)}, Row{"avatar_path": path, "avatar_url": PublicImageURL(path)}); err != nil {
		return nil, err
	}
	if u.AvatarPath != "" && u.AvatarPath != path {
		RemoveImage(db, u.AvatarPath)
	}
	Audit(db, u, "profile.avatar", "profile", u.ID, u.Name, nil)
	return nil, nil
}

func removeAvatar(_ *http.Request, u *User, _ Args) (map[string]any, error) {
	db := u.DB()
	if _, err := db.Update("profiles", Q{"id": Eq(u.ID)}, Row{"avatar_path": nil, "avatar_url": nil}); err != nil {
		return nil, err
	}
	RemoveImage(db, u.AvatarPath)
	Audit(db, u, "profile.avatar_remove", "profile", u.ID, u.Name, nil)
	return nil, nil
}

// called by the browser after a password or email change went through
func logAccountChange(_ *http.Request, u *User, a Args) (map[string]any, error) {
	db := u.DB()
	switch a.Str("kind") {
	case "password":
		Audit(db, u, "profile.password", "profile", u.ID, u.Name, nil)
	case "email":
		au, err := GetAuthUser(u.Token)
		if err != nil {
			return nil, err
		}
		_, _ = db.Update("profiles", Q{"id": Eq(u.ID)}, Row{"email": au.Email})
		newEmail := firstNonEmpty(a.Str("newEmail"), au.Email)
		Audit(db, u, "profile.email", "profile", u.ID, u.Name, map[string]any{"email": []any{u.Email, newEmail}, "confirmed": au.Email == a.Str("newEmail")})
	}
	return nil, nil
}

// ServeActions runs one action from a table, after checking who is calling.
func ServeActions(w http.ResponseWriter, r *http.Request, table map[string]func(*http.Request, *User, Args) (map[string]any, error), adminOnly bool) {
	if !OnlyPost(w, r) {
		return
	}
	a, err := ReadArgs(r)
	if err != nil {
		Result(w, nil, err)
		return
	}
	fn, ok := table[a.Str("action")]
	if !ok {
		Result(w, nil, fmt.Errorf("aksi tidak dikenal: %q", a.Str("action")))
		return
	}
	var me *User
	if adminOnly {
		me, err = RequireAdmin(r)
	} else if me = CurrentUser(r); me == nil {
		err = ErrNotLoggedIn
	}
	if err != nil {
		Result(w, nil, err)
		return
	}
	data, err := fn(r, me, a)
	Result(w, data, err)
}
