// Package data embeds the bundled widget data into the Go functions.
// Vercel's Go runtime does not ship "includeFiles" next to the binary, so reading
// data/*.json from disk failed in production (download of built-in widgets gave 404).
package data

import "embed"

//go:embed widgets.json content.json svg-shards/*.json
var FS embed.FS
