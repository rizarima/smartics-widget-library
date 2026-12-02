package handler

import (
	"net/http"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

// GET /api/v1/cleanup-builds: daily cron that deletes expired build ZIPs.
func CleanupBuilds(w http.ResponseWriter, r *http.Request) { swl.CronCleanupBuilds(w, r) }
