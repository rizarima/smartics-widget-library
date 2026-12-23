package swl

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"

	bundleddata "github.com/rizarima/smartics-widget-library/data"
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

// the files in data/ are embedded in every Go function (data/embed.go); SWL_DATA_DIR, if set,
// reads them from disk instead (handy while editing the JSON locally).
func readJSON(name string, out any) error {
	var b []byte
	var err error
	if d := os.Getenv("SWL_DATA_DIR"); d != "" {
		b, err = os.ReadFile(filepath.Join(d, name))
	} else {
		b, err = bundleddata.FS.ReadFile(name)
	}
	if err != nil {
		return err
	}
	return json.Unmarshal(b, out)
}

var (
	bundledOnce sync.Once
	bundled     map[string]Row
	bundledList []Row
)

// BundledWidget is the built-in widget with this slug (from data/widgets.json), or nil.
func BundledWidget(slug string) Row {
	bundledOnce.Do(loadBundled)
	return bundled[slug]
}

// BundledWidgets lists every built-in widget; callers must not change the rows.
func BundledWidgets() []Row {
	bundledOnce.Do(loadBundled)
	return bundledList
}

func loadBundled() {
	if err := readJSON("widgets.json", &bundledList); err != nil {
		fmt.Println("widgets.json:", err)
	}
	bundled = map[string]Row{}
	for _, w := range bundledList {
		bundled[w.Str("slug")] = w
	}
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
