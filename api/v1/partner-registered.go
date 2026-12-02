package handler

import (
	"net/http"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

// POST /api/v1/partner-registered: WhatsApp notice to the admin about a new partner.
func PartnerRegistered(w http.ResponseWriter, r *http.Request) { swl.PartnerRegistered(w, r) }
