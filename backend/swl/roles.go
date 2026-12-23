package swl

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"slices"
)

// the four account roles (same rules as lib/roles.ts on the website)
var Roles = []string{"superadmin", "admin", "member", "partner"}

// RoleLabel is how a role reads in audit summaries.
var RoleLabel = map[string]string{"superadmin": "Superadmin", "admin": "Admin (engineer)", "member": "Member (sales)", "partner": "Partner"}

func roleLabel(r string) string {
	if l, ok := RoleLabel[r]; ok {
		return l
	}
	return r
}

func IsAdminRole(r string) bool { return r == "admin" || r == "superadmin" }

// AssignableRoles: superadmin may give any role, admin only member/partner.
func AssignableRoles(actorRole string) []string {
	switch actorRole {
	case "superadmin":
		return Roles
	case "admin":
		return []string{"member", "partner"}
	}
	return nil
}

// CanManageAccount: may this admin change role, password or delete the target account?
func CanManageAccount(actor *User, targetRole string) bool {
	return actor != nil && (actor.Role == "superadmin" || (actor.Role == "admin" && !IsAdminRole(targetRole)))
}

func canAssign(actorRole, role string) bool { return slices.Contains(AssignableRoles(actorRole), role) }

// ---------- audit trail ----------

// Audit writes one row in audit_log; the database fills in the actor's name and role. Never fails the action.
func Audit(db *DB, u *User, action, entity string, entityID any, summary string, details map[string]any) {
	if db == nil || u == nil {
		return
	}
	row := Row{"actor_id": u.ID, "action": action, "entity": entity, "entity_id": nil, "summary": nil, "details": nil}
	if entityID != nil && fmt.Sprint(entityID) != "" {
		row["entity_id"] = fmt.Sprint(entityID)
	}
	if summary != "" {
		row["summary"] = summary
	}
	if len(details) > 0 {
		row["details"] = details
	}
	// quiet: only admins may read audit_log, so reading the row back would fail for everyone else
	if err := db.InsertQuiet("audit_log", row); err != nil {
		log.Println("audit:", err)
	}
}

func short(v any) any {
	if s, ok := v.(string); ok && len([]rune(s)) > 300 {
		return string([]rune(s)[:300]) + "…"
	}
	return v
}

// Diff lists the fields whose value changed, as {field: [before, after]}.
func Diff(before Row, after map[string]any, skip ...string) map[string]any {
	out := map[string]any{}
	for k, b := range after {
		if slices.Contains(skip, k) {
			continue
		}
		a := before[k]
		ja, _ := json.Marshal(a)
		jb, _ := json.Marshal(b)
		if string(ja) != string(jb) {
			out[k] = []any{short(a), short(b)}
		}
	}
	return out
}

// RemoveImage deletes an uploaded image; failures are only logged.
func RemoveImage(db *DB, path string) {
	if db == nil || path == "" {
		return
	}
	if err := db.Remove(ImageBucket, []string{path}); err != nil {
		log.Println("remove image:", err)
	}
}

func errf(format string, a ...any) error { return errors.New(fmt.Sprintf(format, a...)) }
