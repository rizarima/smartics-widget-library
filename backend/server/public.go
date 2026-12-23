package server

import (
	"log"
	"maps"
	"net/http"
	"net/url"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/rizarima/smartics-widget-library/backend/swl"
)

const (
	perPage     = 50
	widgetTTL   = 15 * time.Second
	widgetMeta  = "slug,name,kind,categories,template,description,file_name,created_at,hidden,updated_at,uploaded_by,uploaded_by_name,updated_by_name"
	contentRows = "100"
)

// widgetCache keeps the merged widget list for a few seconds, so opening pages does not
// read the whole table from Supabase every time.
type widgetCache struct {
	mu   sync.Mutex
	rows []swl.Row
	at   time.Time
}

func (c *widgetCache) clear() {
	c.mu.Lock()
	c.rows = nil
	c.mu.Unlock()
}

// all lists every widget, newest first: the built-in ones plus those in the database, where a
// database row replaces the built-in widget with the same slug.
func (c *widgetCache) all() []swl.Row {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.rows != nil && time.Since(c.at) < widgetTTL {
		return c.rows
	}
	bySlug := map[string]swl.Row{}
	for _, w := range swl.BundledWidgets() {
		row := maps.Clone(w)
		delete(row, "properties") // only the detail page needs them
		row["source"], row["thumb"] = "bawaan", "/previews/"+url.PathEscape(w.Str("slug"))+".svg"
		bySlug[w.Str("slug")] = row
	}
	complete := true
	if swl.HasSupabase() {
		var rows []swl.Row
		if err := publicDB().Select("widgets", swl.Q{"select": widgetMeta}, &rows); err != nil {
			log.Println("widgets:", err)
			complete = false
		}
		for _, w := range rows {
			slug := w.Str("slug")
			w["source"] = "upload"
			if _, had := bySlug[slug]; had {
				w["source"] = "diubah"
			}
			w["thumb"] = "/api/v1/preview?slug=" + url.QueryEscape(slug) + "&v=" + url.QueryEscape(w.Str("updated_at"))
			bySlug[slug] = w
		}
	}
	out := make([]swl.Row, 0, len(bySlug))
	for _, w := range bySlug {
		out = append(out, w)
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if x, y := a.Str("created_at"), b.Str("created_at"); x != y {
			return x > y
		}
		if x, y := strings.ToLower(a.Str("name")), strings.ToLower(b.Str("name")); x != y {
			return x < y
		}
		return a.Str("slug") < b.Str("slug")
	})
	if complete {
		c.rows, c.at = out, time.Now()
	}
	return out
}

func isHidden(w swl.Row) bool { h, _ := w["hidden"].(bool); return h }

func (c *widgetCache) visible() []swl.Row {
	out := []swl.Row{}
	for _, w := range c.all() {
		if !isHidden(w) {
			out = append(out, w)
		}
	}
	return out
}

func categories(w swl.Row) []string {
	list, _ := w["categories"].([]any)
	out := make([]string, 0, len(list))
	for _, x := range list {
		if s, ok := x.(string); ok {
			out = append(out, s)
		}
	}
	return out
}

func first(rows []swl.Row, n int) []swl.Row { return rows[:min(n, len(rows))] }

func stats(rows []swl.Row) map[string]any {
	per := map[string]int{}
	for _, w := range rows {
		for _, c := range categories(w) {
			per[c]++
		}
	}
	return map[string]any{"total": len(rows), "perCat": per}
}

// publicDB reads what every visitor may read.
func publicDB() *swl.DB { return swl.UserDB(swl.AnonKey()) }

// posts: the database once it has rows, otherwise the bundled samples.
func posts(table string) []swl.Row {
	if swl.HasSupabase() {
		var rows []swl.Row
		if err := publicDB().Select(table, swl.Q{"select": "*", "order": "date.desc,id.desc", "limit": contentRows}, &rows); err != nil {
			log.Println(table+":", err)
		} else if len(rows) > 0 {
			return rows
		}
	}
	return swl.SampleContent(table)
}

func (s *server) home(w http.ResponseWriter, _ *http.Request) {
	var updates, packages, news []swl.Row
	var wg sync.WaitGroup
	for table, dst := range map[string]*[]swl.Row{"updates": &updates, "packages": &packages, "news": &news} {
		wg.Add(1)
		go func() { defer wg.Done(); *dst = posts(table) }()
	}
	all := s.widgets.visible()
	wg.Wait()
	swl.JSON(w, http.StatusOK, map[string]any{
		"stats": stats(all), "latest": first(all, 8),
		"updates": first(updates, 4), "packages": first(packages, 3), "news": first(news, 4),
	})
}

// listWidgets: GET ?cat=&q=&page=
func (s *server) listWidgets(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	cat, text := q.Get("cat"), strings.ToLower(strings.TrimSpace(q.Get("q")))
	page, _ := strconv.Atoi(q.Get("page"))
	all := s.widgets.visible()
	found := []swl.Row{}
	for _, x := range all {
		if (cat == "" || slices.Contains(categories(x), cat)) &&
			(text == "" || strings.Contains(strings.ToLower(x.Str("name")), text) || strings.Contains(strings.ToLower(x.Str("kind")), text)) {
			found = append(found, x)
		}
	}
	from := min(max(page-1, 0), len(found)/perPage+1) * perPage // the limit keeps a huge page number from overflowing
	from = min(from, len(found))
	swl.JSON(w, http.StatusOK, map[string]any{"items": first(found[from:], perPage), "total": len(found), "stats": stats(all)})
}

// widget: GET ?slug= the full widget with its SVG, and widgets of the same category.
func (s *server) widget(w http.ResponseWriter, r *http.Request) {
	slug := r.URL.Query().Get("slug")
	var x swl.Row
	if swl.HasSupabase() {
		row, err := publicDB().One("widgets", swl.Q{"select": "*", "slug": swl.Eq(slug)})
		if err != nil {
			log.Println("widget:", err)
		}
		x = row
	}
	if x == nil {
		if b := swl.BundledWidget(slug); b != nil {
			x = maps.Clone(b)
			x["svg"] = swl.BundledSvg(slug)
		}
	}
	if x == nil || isHidden(x) {
		fail(w, http.StatusNotFound, "Widget tidak ditemukan")
		return
	}
	delete(x, "preview_svg")
	related := []swl.Row{}
	if cats := categories(x); len(cats) > 0 {
		for _, y := range s.widgets.visible() {
			if len(related) < 6 && y.Str("slug") != slug && slices.Contains(categories(y), cats[0]) {
				related = append(related, y)
			}
		}
	}
	swl.JSON(w, http.StatusOK, map[string]any{"widget": x, "related": related})
}

// content: GET ?type=berita|package|update
func (s *server) content(w http.ResponseWriter, r *http.Request) {
	table, ok := swl.ContentTables[r.URL.Query().Get("type")]
	if !ok {
		fail(w, http.StatusNotFound, "Jenis konten tidak dikenal.")
		return
	}
	swl.JSON(w, http.StatusOK, map[string]any{"items": posts(table)})
}

// contentItem: GET ?type=&id= one post, with the widgets of a package.
func (s *server) contentItem(w http.ResponseWriter, r *http.Request) {
	table, ok := swl.ContentTables[r.URL.Query().Get("type")]
	id := r.URL.Query().Get("id")
	var item swl.Row
	if _, err := strconv.ParseInt(id, 10, 64); ok && err == nil {
		for _, x := range posts(table) {
			if x.Str("id") == id {
				item = x
			}
		}
		if item == nil && swl.HasSupabase() { // older than the newest 100
			item, _ = publicDB().One(table, swl.Q{"select": "*", "id": swl.Eq(id)})
		}
	}
	if item == nil {
		fail(w, http.StatusNotFound, "Data tidak ditemukan")
		return
	}
	widgets := []swl.Row{}
	if slugs, _ := item["widget_slugs"].([]any); len(slugs) > 0 {
		bySlug := map[string]swl.Row{}
		for _, x := range s.widgets.visible() {
			bySlug[x.Str("slug")] = x
		}
		for _, v := range slugs {
			if k, ok := v.(string); ok && bySlug[k] != nil {
				widgets = append(widgets, bySlug[k])
			}
		}
	}
	swl.JSON(w, http.StatusOK, map[string]any{"item": item, "widgets": widgets})
}
