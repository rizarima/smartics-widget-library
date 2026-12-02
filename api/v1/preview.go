package handler

import (
	"net/http"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

// GET /api/v1/preview?slug=…: thumbnail of an uploaded widget.
func Preview(w http.ResponseWriter, r *http.Request) { swl.WidgetPreview(w, r) }
