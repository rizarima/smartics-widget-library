package handler

import (
	"net/http"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

// POST /api/v1/builds {action, ...}: Build Manager (watermarked ZIPs) and Trace & Verify (admin and superadmin).
func Builds(w http.ResponseWriter, r *http.Request) { swl.ServeActions(w, r, swl.BuildActions, true) }
