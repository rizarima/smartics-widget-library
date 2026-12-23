package server

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

const maxImage = 5 << 20

var imageExt = map[string]string{"image/png": "png", "image/jpeg": "jpg", "image/svg+xml": "svg", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif"}

// imageFolder is where this visitor may put a picture: their own photo, or (admins) a post's cover.
func imageFolder(u *swl.User, kind string) (string, error) {
	if kind == "avatar" {
		return "avatar/" + u.ID, nil
	}
	if _, ok := swl.ContentTables[kind]; ok && u.IsAdmin() {
		return kind, nil
	}
	return "", errors.New("Tidak boleh menyimpan gambar di sini.")
}

// upload: POST /api/v1/upload?kind=avatar|berita|package|update with the picture as the body.
func (s *server) upload(w http.ResponseWriter, r *http.Request) {
	path, err := func() (string, error) {
		u := swl.CurrentUser(r)
		if u == nil {
			return "", swl.ErrNotLoggedIn
		}
		kind := r.URL.Query().Get("kind")
		folder, err := imageFolder(u, kind)
		if err != nil {
			return "", err
		}
		typ := r.Header.Get("Content-Type")
		ext, ok := imageExt[typ]
		if !ok || (kind == "avatar" && ext == "svg") {
			return "", errors.New("Format gambar tidak didukung.")
		}
		data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxImage))
		if err != nil {
			return "", errors.New("Upload gagal, ukuran gambar maksimal 5 MB.")
		}
		b := make([]byte, 6)
		_, _ = rand.Read(b)
		path := fmt.Sprintf("%s/%d-%s.%s", folder, time.Now().UnixMilli(), hex.EncodeToString(b), ext)
		if err := u.DB().Upload(swl.ImageBucket, path, data, typ, false); err != nil {
			return "", fmt.Errorf("Upload gagal: %w", err)
		}
		return path, nil
	}()
	swl.Result(w, map[string]any{"path": path}, err)
}

// deleteUpload removes a picture that was uploaded for a form that then failed to save.
func (s *server) deleteUpload(w http.ResponseWriter, r *http.Request) {
	u := swl.CurrentUser(r)
	if u == nil {
		swl.Result(w, nil, swl.ErrNotLoggedIn)
		return
	}
	path := r.URL.Query().Get("path")
	kind, _, _ := strings.Cut(path, "/")
	folder, err := imageFolder(u, kind)
	if err == nil && (!strings.HasPrefix(path, folder+"/") || slices.Contains(strings.Split(path, "/"), "..")) {
		err = errors.New("Lokasi gambar tidak valid.")
	}
	if err == nil {
		err = u.DB().Remove(swl.ImageBucket, []string{path})
	}
	swl.Result(w, nil, err)
}
