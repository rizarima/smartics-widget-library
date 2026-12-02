package handler

import (
	"net/http"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

// POST /api/v1/profile {action, ...}: the signed-in user's own profile.
func Profile(w http.ResponseWriter, r *http.Request) {
	swl.ServeActions(w, r, swl.ProfileActions, false)
}
