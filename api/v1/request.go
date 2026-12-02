package handler

import (
	"net/http"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

// POST /api/v1/request: stores a copy of a widget request sent through WhatsApp.
func Request(w http.ResponseWriter, r *http.Request) { swl.WidgetRequest(w, r) }
