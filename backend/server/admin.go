package server

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

const (
	auditPerPage = 50
	historyLimit = "2000" // logins and downloads read for Analytics
)

type adminFunc func(s *server, me *swl.User, q url.Values) (map[string]any, error)

// adminPages: GET /api/v1/admin/<name>, the data behind each admin screen. The database is read as
// the signed-in admin, so its own access rules apply as well.
var adminPages = map[string]adminFunc{
	"pending":   pendingCount,
	"home":      adminHome,
	"analytics": analytics,
	"audit":     auditTrail,
	"users":     users,
	"widgets":   adminWidgets,
	"content":   adminContent,
	"requests":  requests,
	"build":     buildPage,
}

func (s *server) adminPage(fn adminFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		me, err := swl.RequireAdmin(r)
		if err != nil {
			fail(w, http.StatusForbidden, err.Error())
			return
		}
		out, err := fn(s, me, r.URL.Query())
		if err != nil {
			fail(w, http.StatusBadGateway, err.Error())
			return
		}
		swl.JSON(w, http.StatusOK, out)
	}
}

func list(db *swl.DB, table string, q swl.Q) ([]swl.Row, error) {
	rows := []swl.Row{}
	err := db.Select(table, q, &rows)
	return rows, err
}

// loader collects several database reads and keeps the first error.
type loader struct {
	db  *swl.DB
	err error
}

func (l *loader) count(table string, q swl.Q) int {
	n, err := l.db.Count(table, q)
	l.err = errors.Join(l.err, err)
	return n
}

func (l *loader) list(table string, q swl.Q) []swl.Row {
	rows, err := list(l.db, table, q)
	l.err = errors.Join(l.err, err)
	return rows
}

func since30() string { return "gte." + time.Now().UTC().AddDate(0, 0, -30).Format(time.RFC3339) }

func pendingCount(_ *server, me *swl.User, _ url.Values) (map[string]any, error) {
	n, err := me.DB().Count("profiles", swl.Q{"role": "eq.partner", "status": "eq.pending"})
	return map[string]any{"pending": n}, err
}

func adminHome(s *server, me *swl.User, _ url.Values) (map[string]any, error) {
	l := loader{db: me.DB()}
	out := map[string]any{
		"pending":   l.count("profiles", swl.Q{"role": "eq.partner", "status": "eq.pending"}),
		"partners":  l.count("profiles", swl.Q{"role": "eq.partner", "status": "eq.approved"}),
		"requests":  l.count("widget_requests", swl.Q{"created_at": since30()}),
		"downloads": l.count("downloads", swl.Q{"created_at": since30()}),
		"widgets":   len(s.widgets.visible()),
		"recent":    l.list("downloads", swl.Q{"select": "widget_slug,created_at", "order": "created_at.desc", "limit": "8"}),
		"activity":  l.list("audit_log", swl.Q{"select": "id,created_at,actor_name,action,summary", "order": "created_at.desc", "limit": "8"}),
	}
	return out, l.err
}

func analytics(_ *server, me *swl.User, _ url.Values) (map[string]any, error) {
	l := loader{db: me.DB()}
	out := map[string]any{
		"loginsTotal":    l.count("login_log", swl.Q{}),
		"logins30":       l.count("login_log", swl.Q{"created_at": since30()}),
		"downloadsTotal": l.count("downloads", swl.Q{}),
		"downloads30":    l.count("downloads", swl.Q{"created_at": since30()}),
		"logins":         l.list("login_log", swl.Q{"select": "user_id,user_name,email,role,country,city,created_at", "order": "created_at.desc", "limit": historyLimit}),
		"downloads":      l.list("downloads", swl.Q{"select": "widget_slug,user_id,country,city,created_at", "order": "created_at.desc", "limit": historyLimit}),
		"people":         l.list("profiles", swl.Q{"select": "id,full_name,email,role", "order": "full_name"}),
	}
	return out, l.err
}

// searchText drops the characters that have a meaning in a PostgREST filter.
var searchText = strings.NewReplacer("%", " ", "*", " ", ",", " ", "(", " ", ")", " ", `"`, " ", `\`, " ")

func auditTrail(_ *server, me *swl.User, p url.Values) (map[string]any, error) {
	page, _ := strconv.Atoi(p.Get("page"))
	page = min(max(page, 1), 1_000_000)
	q := swl.Q{"select": "*", "order": "created_at.desc", "limit": strconv.Itoa(auditPerPage), "offset": strconv.Itoa((page - 1) * auditPerPage)}
	if v := p.Get("entity"); v != "" {
		q["entity"] = swl.Eq(v)
	}
	if v := p.Get("actor"); v != "" {
		q["actor_id"] = swl.Eq(v)
	}
	if v := strings.TrimSpace(searchText.Replace(p.Get("q"))); v != "" {
		q["or"] = fmt.Sprintf("(summary.ilike.*%[1]s*,actor_name.ilike.*%[1]s*,entity_id.ilike.*%[1]s*)", v)
	}
	rows := []swl.Row{}
	n, err := me.DB().SelectCount("audit_log", q, &rows)
	if err != nil {
		return nil, err
	}
	people, err := list(me.DB(), "profiles", swl.Q{"select": "id,full_name,email,role", "role": "neq.partner", "order": "full_name"})
	return map[string]any{"rows": rows, "count": n, "pages": max(1, (n+auditPerPage-1)/auditPerPage), "people": people}, err
}

func users(_ *server, me *swl.User, _ url.Values) (map[string]any, error) {
	rows, err := list(me.DB(), "profiles", swl.Q{"select": "id,email,full_name,company,phone,role,status,avatar_url,created_at,approved_at", "order": "created_at.desc"})
	return map[string]any{"rows": rows, "gateway": swl.HasWhatsAppGateway(), "canManage": swl.HasServiceKey()}, err
}

func adminWidgets(s *server, _ *swl.User, _ url.Values) (map[string]any, error) {
	return map[string]any{"widgets": s.widgets.all()}, nil
}

func adminContent(s *server, me *swl.User, p url.Values) (map[string]any, error) {
	table, ok := swl.ContentTables[p.Get("type")]
	if !ok {
		return nil, errors.New("Jenis konten tidak dikenal.")
	}
	rows, err := list(me.DB(), table, swl.Q{"select": "*", "order": "date.desc,id.desc"})
	out := map[string]any{"items": rows, "widgets": []swl.Row{}}
	if table == "packages" {
		out["widgets"] = pickList(s.widgets.visible())
	}
	return out, err
}

// pickList is the short form of the widgets for a checklist.
func pickList(rows []swl.Row) []swl.Row {
	out := make([]swl.Row, 0, len(rows))
	for _, w := range rows {
		out = append(out, swl.Row{"slug": w["slug"], "name": w["name"], "categories": w["categories"]})
	}
	return out
}

func requests(_ *server, me *swl.User, _ url.Values) (map[string]any, error) {
	rows, err := list(me.DB(), "widget_requests", swl.Q{"select": "*", "order": "created_at.desc", "limit": "300"})
	return map[string]any{"rows": rows}, err
}

func buildPage(s *server, me *swl.User, _ url.Values) (map[string]any, error) {
	partners, err := swl.ListPartnersForBuild(me.DB())
	if err != nil {
		return nil, err
	}
	builds, err := swl.ListBuilds(me.DB())
	if err != nil {
		return nil, err
	}
	packages := []swl.Row{}
	for _, p := range posts("packages") {
		slugs := p["widget_slugs"]
		if slugs == nil {
			slugs = []any{}
		}
		packages = append(packages, swl.Row{"id": p["id"], "name": p["name"], "widget_slugs": slugs})
	}
	return map[string]any{"widgets": pickList(s.widgets.all()), "packages": packages, "partners": partners, "builds": builds, "hasSecret": swl.HasWatermarkSecret()}, nil
}
