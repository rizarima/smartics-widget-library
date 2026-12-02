package swl

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"os"
	"regexp"
	"strings"
	"time"
)

// Watermarks are signed with WATERMARK_SECRET so a partner can't forge or edit one.
// The format is the same as the old Node version, so builds made before the move still verify.
func watermarkSecret() string {
	if s := os.Getenv("WATERMARK_SECRET"); s != "" {
		return s
	}
	return "dev-only-insecure-secret-change-me"
}

func HasWatermarkSecret() bool { return os.Getenv("WATERMARK_SECRET") != "" }

func randHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return strings.ToUpper(hex.EncodeToString(b))
}

// GenWatermarkID: one unique ID per build, e.g. SWL-261115-A9F8B2C.
func GenWatermarkID() string {
	return fmt.Sprintf("SWL-%s-%s", time.Now().Format("060102"), randHex(4)[:7])
}

// GenPartnerUniqueID: one ID per partner account, e.g. PTR-7F3A1C9B2D.
func GenPartnerUniqueID() string { return "PTR-" + randHex(5) }

func wmHMAC(id string) string {
	m := hmac.New(sha256.New, []byte(watermarkSecret()))
	m.Write([]byte(id))
	return hex.EncodeToString(m.Sum(nil))[:20]
}

// SignWatermark: token = base64url("<id>.<hmac>").
func SignWatermark(id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(id + "." + wmHMAC(id)))
}

// VerifyWatermark returns the watermark ID inside a token, or "" when it is invalid or forged.
func VerifyWatermark(token string) string {
	raw, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(strings.TrimSpace(token), "="))
	if err != nil {
		return ""
	}
	s := string(raw)
	i := strings.LastIndex(s, ".")
	if i < 0 {
		return ""
	}
	id, sig := s[:i], s[i+1:]
	if !hmac.Equal([]byte(sig), []byte(wmHMAC(id))) {
		return ""
	}
	return id
}

var svgOpen = regexp.MustCompile(`(?i)<svg\b[^>]*>`)

// EmbedWatermark puts the token in a hidden <metadata> tag right after the opening <svg>.
func EmbedWatermark(svg, token string) string {
	loc := svgOpen.FindStringIndex(svg)
	if loc == nil {
		return svg
	}
	tag := `<metadata xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:RDF><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier>` + token + `</dc:identifier></rdf:Description></rdf:RDF></metadata>`
	return svg[:loc[1]] + tag + svg[loc[1]:]
}

var (
	reDC      = regexp.MustCompile(`(?i)<dc:identifier>([^<]+)</dc:identifier>`)
	reDataAtt = regexp.MustCompile(`(?i)data-swl-auth="([^"]+)"`)
)

// ExtractWatermarkToken finds the token in a suspect SVG.
func ExtractWatermarkToken(svg string) string {
	if m := reDC.FindStringSubmatch(svg); m != nil {
		return strings.TrimSpace(m[1])
	}
	if m := reDataAtt.FindStringSubmatch(svg); m != nil {
		return strings.TrimSpace(m[1])
	}
	return ""
}

var (
	reComment = regexp.MustCompile(`<!--[\s\S]*?-->`)
	reBetween = regexp.MustCompile(`>\s+<`)
	reSpaces  = regexp.MustCompile(`\s{2,}`)
	reBreaks  = regexp.MustCompile(`[\r\n\t]+`)
)

// MinifySvg strips comments and collapses whitespace into one line.
func MinifySvg(svg string) string {
	svg = reComment.ReplaceAllString(svg, "")
	svg = reBetween.ReplaceAllString(svg, "><")
	svg = reSpaces.ReplaceAllString(svg, " ")
	svg = reBreaks.ReplaceAllString(svg, "")
	return strings.TrimSpace(svg)
}

// WatermarkSvg: sign -> embed -> minify.
func WatermarkSvg(svg, watermarkID string) string {
	return MinifySvg(EmbedWatermark(svg, SignWatermark(watermarkID)))
}
