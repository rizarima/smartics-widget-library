package handler

import (
	"net/http"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

// POST /api/v1/login-log: records a sign-in with its rough location.
func LoginLog(w http.ResponseWriter, r *http.Request) { swl.LoginLog(w, r) }
