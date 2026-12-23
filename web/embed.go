// Package web embeds the built front end (web/dist, made by `npm run build` in this folder)
// into the Go program, so one file serves both the screens and the API.
package web

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var files embed.FS

// Dist is the built front end; it has no index.html until `npm run build` has run.
func Dist() fs.FS {
	d, err := fs.Sub(files, "dist")
	if err != nil {
		panic(err)
	}
	return d
}
