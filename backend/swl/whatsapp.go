package swl

import (
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
)

var nonDigit = regexp.MustCompile(`\D`)

// WaNumber: 0878… / +62878… -> 62878…
func WaNumber(p string) string {
	d := nonDigit.ReplaceAllString(p, "")
	if strings.HasPrefix(d, "0") {
		return "62" + d[1:]
	}
	return d
}

// WaLink opens WhatsApp with the message filled in.
func WaLink(phone, text string) string {
	return "https://wa.me/" + WaNumber(phone) + "?text=" + strings.ReplaceAll(url.QueryEscape(text), "+", "%20")
}

// SendWhatsApp sends automatically through Fonnte when FONNTE_TOKEN is set; false otherwise.
func SendWhatsApp(phone, message string) bool {
	token := os.Getenv("FONNTE_TOKEN")
	if token == "" || WaNumber(phone) == "" {
		return false
	}
	form := url.Values{"target": {WaNumber(phone)}, "message": {message}, "countryCode": {"62"}}
	req, err := http.NewRequest("POST", "https://api.fonnte.com/send", strings.NewReader(form.Encode()))
	if err != nil {
		return false
	}
	req.Header.Set("Authorization", token)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := httpClient.Do(req)
	if err != nil {
		return false
	}
	defer res.Body.Close()
	var j map[string]any
	_ = json.NewDecoder(res.Body).Decode(&j)
	return res.StatusCode < 300 && j["status"] != false
}

// AdminPhone receives the "new partner" notice.
func AdminPhone() string {
	if p := os.Getenv("ADMIN_WHATSAPP"); p != "" {
		return p
	}
	return WhatsAppAdmin
}

// HasWhatsAppGateway: messages are sent automatically instead of through the admin's own WhatsApp.
func HasWhatsAppGateway() bool { return os.Getenv("FONNTE_TOKEN") != "" }
