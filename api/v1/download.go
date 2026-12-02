package handler

import (
	"net/http"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

// GET /api/v1/download?slug=…: widget SVG for members, admins and approved partners.
func Download(w http.ResponseWriter, r *http.Request) { swl.WidgetDownload(w, r) }
