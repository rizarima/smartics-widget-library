package handler

import (
	"net/http"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

// POST /api/v1/admin {action, ...}: user, partner, content and widget management (admin and superadmin).
func Admin(w http.ResponseWriter, r *http.Request) { swl.ServeActions(w, r, swl.AdminActions, true) }
