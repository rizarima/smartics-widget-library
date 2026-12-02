package swl

import (
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"
)

// AdminActions are the calls behind POST /api/v1/admin (Admin pages of the website).
var AdminActions = map[string]func(r *http.Request, me *User, a Args) (map[string]any, error){
	"approvePartner":      approvePartner,
	"setPartnerStatus":    setPartnerStatus,
	"setRole":             setRole,
	"createUser":          createUser,
	"setUserPassword":     setUserPassword,
	"deleteUser":          deleteUser,
	"saveContent":         saveContent,
	"deleteContent":       deleteContent,
	"importSampleContent": importSampleContent,
	"saveWidget":          saveWidget,
	"getWidgetProps":      getWidgetProps,
	"updateWidgetMeta":    updateWidgetMeta,
	"deleteWidget":        deleteWidget,
}

func who(p Row) string { return firstNonEmpty(p.Str("full_name"), p.Str("email"), "?") }

func target(db *DB, id string) (Row, error) {
	t, err := db.One("profiles", Q{"select": "id,email,full_name,phone,role,status,avatar_path", "id": Eq(id)})
	if err != nil {
		return nil, err
	}
	if t == nil {
		return nil, errors.New("Akun tidak ditemukan.")
	}
	return t, nil
}

func mustManage(me *User, t Row) error {
	if !CanManageAccount(me, t.Str("role")) {
		return errors.New("Hanya superadmin yang bisa mengatur akun admin dan superadmin.")
	}
	return nil
}

func now() string { return time.Now().UTC().Format(time.RFC3339Nano) }

// ---------- partners ----------

func approvePartner(r *http.Request, me *User, a Args) (map[string]any, error) {
	db, id := me.DB(), a.Str("id")
	rows, err := db.Update("profiles", Q{"id": Eq(id), "select": "full_name,email,phone"}, Row{"status": "approved", "approved_at": now()})
	if err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, errors.New("Akun tidak ditemukan.")
	}
	p := rows[0]
	origin := firstNonEmpty(a.Str("origin"), Origin(r))
	msg := fmt.Sprintf("Halo %s, akun partner Anda di %s sudah disetujui. Sekarang Anda bisa login dan mengunduh widget di %s/widgets\n\nTerima kasih.", p.Str("full_name"), SiteName, origin)
	sent := SendWhatsApp(p.Str("phone"), msg)
	Audit(db, me, "partner.approve", "user", id, fmt.Sprintf("%s (%s)", who(p), p.Str("email")), nil)
	var wa any
	if p.Str("phone") != "" {
		wa = WaLink(p.Str("phone"), msg)
	}
	return map[string]any{"sent": sent, "waUrl": wa}, nil
}

func setPartnerStatus(_ *http.Request, me *User, a Args) (map[string]any, error) {
	db, id, status := me.DB(), a.Str("id"), a.Str("status")
	if !slices.Contains([]string{"pending", "approved", "rejected"}, status) {
		return nil, errors.New("Status tidak dikenal.")
	}
	t, err := target(db, id)
	if err != nil {
		return nil, err
	}
	if err := mustManage(me, t); err != nil {
		return nil, err
	}
	if _, err := db.Update("profiles", Q{"id": Eq(id)}, Row{"status": status}); err != nil {
		return nil, err
	}
	action := "partner.approve"
	if status == "rejected" {
		action = "partner.reject"
		if t.Str("status") == "approved" {
			action = "partner.revoke"
		}
	}
	Audit(db, me, action, "user", id, fmt.Sprintf("%s (%s)", who(t), t.Str("email")), map[string]any{"status": []any{t.Str("status"), status}})
	return nil, nil
}

func setRole(_ *http.Request, me *User, a Args) (map[string]any, error) {
	db, id, role := me.DB(), a.Str("id"), a.Str("role")
	if !canAssign(me.Role, role) {
		return nil, errors.New("Anda tidak bisa memberi peran ini.")
	}
	if me.ID == id {
		return nil, errors.New("Tidak bisa mengubah peran akun sendiri.")
	}
	t, err := target(db, id)
	if err != nil {
		return nil, err
	}
	if err := mustManage(me, t); err != nil {
		return nil, err
	}
	patch := Row{"role": role}
	if role != "partner" {
		patch["status"] = "approved"
	}
	if _, err := db.Update("profiles", Q{"id": Eq(id)}, patch); err != nil {
		return nil, err
	}
	Audit(db, me, "user.role", "user", id, fmt.Sprintf("%s: %s → %s", who(t), roleLabel(t.Str("role")), roleLabel(role)), map[string]any{"role": []any{t.Str("role"), role}})
	return nil, nil
}

// ---------- users (needs SUPABASE_SERVICE_ROLE_KEY) ----------

func createUser(_ *http.Request, me *User, a Args) (map[string]any, error) {
	u := a.Map("user")
	email, pw, role := strings.TrimSpace(u.Str("email")), u.Str("password"), u.Str("role")
	if email == "" || len(pw) < 6 {
		return nil, errors.New("Email dan password (minimal 6 karakter) wajib diisi.")
	}
	if !slices.Contains(Roles, role) || !canAssign(me.Role, role) {
		return nil, errors.New("Anda tidak bisa memberi peran ini.")
	}
	sa, err := AdminDB()
	if err != nil {
		return nil, err
	}
	au, err := sa.AdminCreateUser(email, pw, map[string]any{"full_name": u.Str("full_name"), "company": u.Str("company"), "phone": u.Str("phone")})
	if err != nil {
		return nil, err
	}
	// the sign-up trigger made a pending partner profile; set the chosen role (checked above)
	nullable := func(s string) any {
		if s == "" {
			return nil
		}
		return s
	}
	if _, err := sa.Upsert("profiles", Row{"id": au.ID, "email": au.Email, "full_name": nullable(u.Str("full_name")), "company": nullable(u.Str("company")), "phone": nullable(u.Str("phone")), "role": role, "status": "approved", "approved_at": now()}); err != nil {
		return nil, err
	}
	Audit(me.DB(), me, "user.create", "user", au.ID, fmt.Sprintf("%s (%s) sebagai %s", firstNonEmpty(u.Str("full_name"), email), email, roleLabel(role)), nil)
	return nil, nil
}

func setUserPassword(_ *http.Request, me *User, a Args) (map[string]any, error) {
	db, id, pw := me.DB(), a.Str("id"), a.Str("password")
	if len(pw) < 6 {
		return nil, errors.New("Password minimal 6 karakter.")
	}
	t, err := target(db, id)
	if err != nil {
		return nil, err
	}
	if err := mustManage(me, t); err != nil {
		return nil, err
	}
	sa, err := AdminDB()
	if err != nil {
		return nil, err
	}
	if err := sa.AdminUpdateUser(id, map[string]any{"password": pw}); err != nil {
		return nil, err
	}
	Audit(db, me, "user.password", "user", id, fmt.Sprintf("%s (%s)", who(t), t.Str("email")), nil)
	return nil, nil
}

func deleteUser(_ *http.Request, me *User, a Args) (map[string]any, error) {
	db, id := me.DB(), a.Str("id")
	if me.ID == id {
		return nil, errors.New("Tidak bisa menghapus akun sendiri.")
	}
	t, err := target(db, id)
	if err != nil {
		return nil, err
	}
	if err := mustManage(me, t); err != nil {
		return nil, err
	}
	sa, err := AdminDB()
	if err != nil {
		return nil, err
	}
	if err := sa.AdminDeleteUser(id); err != nil {
		return nil, err
	}
	RemoveImage(sa, t.Str("avatar_path"))
	Audit(db, me, "user.delete", "user", id, fmt.Sprintf("%s (%s), peran %s", who(t), t.Str("email"), roleLabel(t.Str("role"))), nil)
	return nil, nil
}

// ---------- news / packages / updates ----------

var contentFields = map[string][]string{
	"news":     {"date", "title", "body"},
	"updates":  {"date", "title", "body"},
	"packages": {"date", "name", "version", "template", "category", "description", "body", "widget_slugs"},
}

func contentTable(t string) (string, error) {
	if tb, ok := ContentTables[t]; ok {
		return tb, nil
	}
	return "", errors.New("Jenis konten tidak dikenal.")
}

// item.image_path: a file the browser just uploaded to Storage (<type>/...); item.removeImage: drop the cover
func saveContent(_ *http.Request, me *User, a Args) (map[string]any, error) {
	db, typ, item := me.DB(), a.Str("type"), a.Map("item")
	table, err := contentTable(typ)
	if err != nil {
		return nil, err
	}
	row := Row{}
	for _, f := range contentFields[table] {
		if v, ok := item[f]; ok {
			if v == "" {
				v = nil
			}
			row[f] = v
		}
	}
	if row.Str("date") == "" {
		row["date"] = time.Now().Format("2006-01-02")
	}
	if table == "packages" {
		slugs, _ := row["widget_slugs"].([]any)
		if slugs == nil {
			slugs = []any{}
		}
		row["widget_slugs"] = slugs
		row["count"] = len(slugs)
	}
	if p := item.Str("image_path"); p != "" {
		if !strings.HasPrefix(p, typ+"/") || strings.Contains(p, "..") {
			return nil, errors.New("Lokasi gambar tidak valid.")
		}
		row["image_path"], row["image_url"] = p, PublicImageURL(p)
	} else if b, _ := item["removeImage"].(bool); b {
		row["image_path"], row["image_url"] = nil, nil
	}
	var old Row
	id := item["id"]
	if id != nil && fmt.Sprint(id) != "" {
		if old, err = db.One(table, Q{"select": "*", "id": Eq(id)}); err != nil {
			return nil, err
		}
		if old == nil {
			return nil, errors.New("Data tidak ditemukan (mungkin sudah dihapus).")
		}
		if _, err := db.Update(table, Q{"id": Eq(id)}, row); err != nil {
			return nil, err
		}
	} else {
		row["created_by"], row["created_by_name"] = me.ID, me.Name
		rows, err := db.Insert(table, row)
		if err != nil {
			return nil, err
		}
		if len(rows) > 0 {
			id = rows[0]["id"]
		}
	}
	// the replaced or removed cover is deleted from Storage
	if _, touched := row["image_path"]; touched && old.Str("image_path") != "" && old.Str("image_path") != row.Str("image_path") {
		RemoveImage(db, old.Str("image_path"))
	}
	title := firstNonEmpty(row.Str("title"), row.Str("name"))
	if old != nil {
		Audit(db, me, "content.update", table, id, title, Diff(old, row, "image_url", "count"))
	} else {
		Audit(db, me, "content.create", table, id, title, nil)
	}
	return nil, nil
}

func deleteContent(_ *http.Request, me *User, a Args) (map[string]any, error) {
	db, id := me.DB(), a["id"]
	table, err := contentTable(a.Str("type"))
	if err != nil {
		return nil, err
	}
	old, _ := db.One(table, Q{"select": "*", "id": Eq(id)})
	if err := db.Delete(table, Q{"id": Eq(id)}); err != nil {
		return nil, err
	}
	RemoveImage(db, old.Str("image_path"))
	Audit(db, me, "content.delete", table, id, firstNonEmpty(old.Str("title"), old.Str("name")), nil)
	return nil, nil
}

// copies the sample posts into the database so they can be edited
func importSampleContent(_ *http.Request, me *User, a Args) (map[string]any, error) {
	db := me.DB()
	table, err := contentTable(a.Str("type"))
	if err != nil {
		return nil, err
	}
	var rows []Row
	for _, r := range SampleContent(table) {
		o := Row{"created_by_name": OwnerName}
		for _, f := range append(slices.Clone(contentFields[table]), "image_url") {
			if v, ok := r[f]; ok {
				o[f] = v
			}
		}
		if table == "packages" {
			s, _ := o["widget_slugs"].([]any)
			o["count"] = len(s)
		}
		rows = append(rows, o)
	}
	if len(rows) == 0 {
		return nil, errors.New("Tidak ada contoh bawaan.")
	}
	if _, err := db.Insert(table, rows); err != nil {
		return nil, err
	}
	Audit(db, me, "content.import", table, nil, fmt.Sprintf("%d contoh bawaan", len(rows)), nil)
	return nil, nil
}

// ---------- widgets ----------

var widgetFields = []string{"name", "kind", "categories", "template", "description", "properties", "hidden"}
var hasServerBlock = regexp.MustCompile(`<server[\s>]`)

func cleanProps(v any) ([]Row, error) {
	list, ok := v.([]any)
	if !ok {
		return nil, errors.New("Properties tidak valid.")
	}
	out := make([]Row, 0, len(list))
	for _, x := range list {
		p, _ := x.(map[string]any)
		pr := Row(p)
		label := pr.Str("label")
		if _, has := p["label"]; !has || p["label"] == nil {
			label = pr.Str("name")
		}
		out = append(out, Row{"name": pr.Str("name"), "label": label, "type": p["type"], "default": p["default"], "desc": strings.TrimSpace(pr.Str("desc"))})
	}
	return out, nil
}

func saveWidget(_ *http.Request, me *User, a Args) (map[string]any, error) {
	db, w := me.DB(), a.Map("widget")
	slug, svg := w.Str("slug"), w.Str("svg")
	if slug == "" || svg == "" || !hasServerBlock.MatchString(svg) {
		return nil, errors.New("File bukan widget SmartICS (tidak ada blok <server>).")
	}
	props, err := cleanProps(w["properties"])
	if err != nil {
		return nil, err
	}
	prev, _ := db.One("widgets", Q{"select": "slug,uploaded_by,uploaded_by_name,created_at", "slug": Eq(slug)})
	t := now()
	row := Row{
		"slug": slug, "name": w["name"], "kind": w["kind"], "categories": w["categories"], "template": w["template"], "description": w["description"],
		"properties": props, "file_name": w["file_name"], "svg": svg, "preview_svg": w["preview_svg"], "hidden": false, "updated_at": t,
		// the first uploader stays recorded when someone uploads a new file for the same widget
		"uploaded_by": firstNonEmpty(prev.Str("uploaded_by"), me.ID), "uploaded_by_name": firstNonEmpty(prev.Str("uploaded_by_name"), me.Name),
		"updated_by": me.ID, "updated_by_name": me.Name,
		"created_at": firstNonEmpty(prev.Str("created_at"), t[:10]),
	}
	if _, err := db.Upsert("widgets", row); err != nil {
		return nil, err
	}
	action := "widget.upload"
	if prev != nil || BundledWidget(slug) != nil {
		action = "widget.replace"
	}
	Audit(db, me, action, "widget", slug, fmt.Sprintf("%s (%s)", w.Str("name"), w.Str("file_name")), map[string]any{"properties": len(props), "categories": w["categories"]})
	return nil, nil
}

func getWidgetProps(_ *http.Request, me *User, a Args) (map[string]any, error) {
	slug := a.Str("slug")
	row, _ := me.DB().One("widgets", Q{"select": "properties", "slug": Eq(slug)})
	props := row["properties"]
	if props == nil {
		props = BundledWidget(slug)["properties"]
	}
	if props == nil {
		props = []any{}
	}
	return map[string]any{"properties": props}, nil
}

// edit name/category/description/properties/hidden of any widget (a bundled one is copied into the database first)
func updateWidgetMeta(_ *http.Request, me *User, a Args) (map[string]any, error) {
	db, slug, patch := me.DB(), a.Str("slug"), a.Map("patch")
	clean := Row{}
	for _, k := range widgetFields {
		if v, ok := patch[k]; ok {
			clean[k] = v
		}
	}
	if v, ok := clean["properties"]; ok && v != nil {
		p, err := cleanProps(v)
		if err != nil {
			return nil, err
		}
		clean["properties"] = p
	}
	stamp := Row{"updated_at": now(), "updated_by": me.ID, "updated_by_name": me.Name}
	existing, err := db.One("widgets", Q{"select": "slug,name,kind,categories,template,description,properties,hidden", "slug": Eq(slug)})
	if err != nil {
		return nil, err
	}
	before := existing
	if before == nil {
		before = BundledWidget(slug)
	}
	if before == nil {
		return nil, errors.New("Widget tidak ditemukan")
	}
	if existing == nil {
		ins := Row{}
		for k, v := range before {
			ins[k] = v
		}
		ins["svg"] = BundledSvg(slug)
		for k, v := range clean {
			ins[k] = v
		}
		for k, v := range stamp {
			ins[k] = v
		}
		if _, err := db.Insert("widgets", ins); err != nil {
			return nil, err
		}
	} else {
		up := Row{}
		for k, v := range clean {
			up[k] = v
		}
		for k, v := range stamp {
			up[k] = v
		}
		if _, err := db.Update("widgets", Q{"slug": Eq(slug)}, up); err != nil {
			return nil, err
		}
	}
	action := "widget.update"
	if len(clean) == 1 {
		if h, ok := clean["hidden"]; ok {
			action = "widget.show"
			if b, _ := h.(bool); b {
				action = "widget.hide"
			}
		} else if _, ok := clean["properties"]; ok {
			action = "widget.properties"
		}
	}
	details := Diff(before, clean, "properties")
	if newProps, ok := clean["properties"].([]Row); ok {
		// only the properties whose label or purpose changed
		old := map[string]Row{}
		if list, ok := before["properties"].([]any); ok {
			for _, x := range list {
				if m, ok := x.(map[string]any); ok {
					old[Row(m).Str("name")] = m
				}
			}
		}
		for _, p := range newProps {
			o, had := old[p.Str("name")]
			if !had || o.Str("label") != p.Str("label") || o.Str("desc") != p.Str("desc") {
				var was any
				if had {
					was = fmt.Sprintf("%s: %s", o.Str("label"), firstNonEmpty(o.Str("desc"), "-"))
				}
				details["properti "+p.Str("name")] = []any{was, fmt.Sprintf("%s: %s", p.Str("label"), firstNonEmpty(p.Str("desc"), "-"))}
			}
		}
	}
	Audit(db, me, action, "widget", slug, firstNonEmpty(clean.Str("name"), before.Str("name")), details)
	return nil, nil
}

func deleteWidget(_ *http.Request, me *User, a Args) (map[string]any, error) {
	db, slug := me.DB(), a.Str("slug")
	old, _ := db.One("widgets", Q{"select": "name,file_name", "slug": Eq(slug)})
	if err := db.Delete("widgets", Q{"slug": Eq(slug)}); err != nil {
		return nil, err
	}
	action := "widget.delete"
	if BundledWidget(slug) != nil {
		action = "widget.reset"
	}
	Audit(db, me, action, "widget", slug, firstNonEmpty(old.Str("name"), slug), nil)
	return nil, nil
}
