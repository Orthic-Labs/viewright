// Package functions checks the web routes under functions/: the updater manifest for older installs
// (releases/latest.json.ts).
package functions

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// handlerLimit bounds one node run of a handler.
const handlerLimit = 60 * time.Second

// handlerURL is the file URL of a file under functions/, three directories up from this package.
func handlerURL(t *testing.T, file ...string) string {
	t.Helper()
	abs, err := filepath.Abs(filepath.Join(append([]string{"..", "..", "..", "functions"}, file...)...))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(abs); err != nil {
		t.Fatalf("the handler is not where the test expects it: %v", err)
	}
	slashed := filepath.ToSlash(abs)
	if !strings.HasPrefix(slashed, "/") {
		slashed = "/" + slashed
	}
	return (&url.URL{Scheme: "file", Path: slashed}).String()
}

// runHandler runs module under node with the handler's URL and the requests as JSON, and returns one
// reply per printed line.
func runHandler[Reply any](t *testing.T, module, handler string, requests any) []Reply {
	t.Helper()
	node, err := exec.LookPath("node")
	if err != nil {
		t.Fatalf("node is not on PATH, so the handler cannot run: %v", err)
	}
	payload, err := json.Marshal(requests)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), handlerLimit)
	defer cancel()
	cmd := exec.CommandContext(ctx, node, "--input-type=module", "--eval", module, handler, string(payload))
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	out, err := cmd.Output()
	if err != nil {
		t.Fatalf("node failed to run the handler: %v: %s", err, strings.TrimSpace(stderr.String()))
	}
	var replies []Reply
	scanner := bufio.NewScanner(bytes.NewReader(out))
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var reply Reply
		if err := json.Unmarshal([]byte(line), &reply); err != nil {
			t.Fatalf("node printed a line that is not a reply: %q: %v", line, err)
		}
		replies = append(replies, reply)
	}
	if len(replies) == 0 {
		t.Fatalf("node printed nothing; stderr: %s", strings.TrimSpace(stderr.String()))
	}
	return replies
}
