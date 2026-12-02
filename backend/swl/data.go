package swl

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"
)

// buckets and limits shared with the website (lib/images.ts, lib/build-config.ts)
const (
	ImageBucket   = "images"
	BuildBucket   = "widget-builds"
	BatchSize     = 40 // widgets per build batch; keeps each call well under the function timeout
	RetentionDays = 2  // build ZIPs are deleted after this many days
	SiteName      = "SmartICS Widget Library"
	OwnerName     = "Rizky Fajar Wiratama"
	WhatsAppAdmin = "6287872689993"
	svgShardCount = 16
)

// ContentTables maps the URL type to its table (berita -> news, ...).
var ContentTables = map[string]string{"berita": "news", "package": "packages", "update": "updates"}

// the files in data/ are bundled with the functions (see "includeFiles" in vercel.json)
func dataPath(name string) string {
	dirs := []string{os.Getenv("SWL_DATA_DIR"), "data", "../data", "../../data", "/var/task/data"}
	for _, d := range dirs {
		if d == "" {
			continue
		}
		p := filepath.Join(d, name)
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return filepath.Join("data", name)
}

func readJSON(name string, out any) error {
	b, err := os.ReadFile(dataPath(name))
	if err != nil {
		return err
	}
	return json.Unmarshal(b, out)
}

var (
	bundledOnce sync.Once
	bundled     map[string]Row
)

// BundledWidget is the built-in widget with this slug (from data/widgets.json), or nil.
func BundledWidget(slug string) Row {
	bundledOnce.Do(func() {
		var list []Row
		if err := readJSON("widgets.json", &list); err != nil {
			fmt.Println("widgets.json:", err)
		}
		bundled = map[string]Row{}
		for _, w := range list {
			bundled[w.Str("slug")] = w
		}
	})
	return bundled[slug]
}

// shard of data/svg-shards for a slug; same hash as lib/data.ts
func shardKey(slug string) int {
	var h uint32
	for _, c := range slug {
		h = h*31 + uint32(c)
	}
	return int(h % svgShardCount)
}

// BundledSvg is the master SVG of a built-in widget, or "".
func BundledSvg(slug string) string {
	var m map[string]string
	if err := readJSON(fmt.Sprintf("svg-shards/shard-%d.json", shardKey(slug)), &m); err != nil {
		return ""
	}
	return m[slug]
}

// SampleContent is the bundled news/packages/updates for one table.
func SampleContent(table string) []Row {
	var all map[string][]Row
	if err := readJSON("content.json", &all); err != nil {
		return nil
	}
	return all[table]
}

func lookupEnv(k string) string { return os.Getenv(k) }
