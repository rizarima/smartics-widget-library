package server

import (
	"bufio"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"strings"
)

// LoadEnvFile reads KEY=value lines into the environment. Values that are already set win.
// A missing file is not an error; found tells whether it was there.
func LoadEnvFile(path string) (found bool, err error) {
	f, err := os.Open(path)
	if errors.Is(err, fs.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for n := 1; sc.Scan(); n++ {
		line := strings.TrimSpace(sc.Text())
		if n == 1 {
			line = strings.TrimPrefix(line, "\ufeff") // Notepad may add a byte order mark
		}
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			return true, fmt.Errorf("%s baris %d: harus berbentuk NAMA=nilai", path, n)
		}
		k, v = strings.TrimSpace(k), strings.TrimSpace(v)
		if len(v) > 1 && (v[0] == '"' || v[0] == '\'') && v[len(v)-1] == v[0] {
			v = v[1 : len(v)-1]
		}
		if os.Getenv(k) == "" {
			os.Setenv(k, v)
		}
	}
	return true, sc.Err()
}

// ApplyAliases lets the settings use the short names SUPABASE_URL and SUPABASE_ANON_KEY;
// the shared backend code reads the names the Vercel site already uses.
func ApplyAliases() {
	for short, long := range map[string]string{
		"SUPABASE_URL":      "NEXT_PUBLIC_SUPABASE_URL",
		"SUPABASE_ANON_KEY": "NEXT_PUBLIC_SUPABASE_ANON_KEY",
	} {
		if v := os.Getenv(short); v != "" {
			os.Setenv(long, v)
		}
	}
}
