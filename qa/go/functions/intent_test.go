// Package functions checks the web routes under functions/: the retired checkout route
// (api/checkout/intent.ts) and the updater manifest for older installs (releases/latest.json.ts).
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

const (
	intentTarget  = "https://store.viewright.cc/checkout"
	intentRetired = "retired-redirect-to-rightapps"
	intentQuery   = "?sku=VR-PERSONAL"
	intentBaseURL = "https://viewright.cc/api/checkout/intent"
	intentLimit   = 60 * time.Second
)

// intentModule is the only code that node runs. It is fixed text: the handler's file URL and the
// request list arrive as arguments. It imports the real handler, calls it with a Pages-style
// context and prints one JSON line per request. No network is used.
const intentModule = `
const [handlerURL, requestsJSON] = process.argv.slice(1);
globalThis.fetch = () => { throw new Error("the handler must not call out"); };
const { onRequest } = await import(handlerURL);
if (typeof onRequest !== "function") throw new Error("the handler does not export onRequest");
for (const r of JSON.parse(requestsJSON)) {
  const response = await onRequest({ request: new Request(r.url, { method: r.method }) });
  const headers = {};
  for (const [name, value] of response.headers) headers[name] = value;
  console.log(JSON.stringify({ method: r.method, url: r.url, status: response.status, headers }));
}
`

type intentRequest struct {
	Method string `json:"method"`
	URL    string `json:"url"`
}

type intentReply struct {
	Method  string            `json:"method"`
	URL     string            `json:"url"`
	Status  int               `json:"status"`
	Headers map[string]string `json:"headers"`
}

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

// runIntent runs the handler under node on each request and returns one reply per request.
func runIntent(t *testing.T, requests []intentRequest) []intentReply {
	t.Helper()
	replies := runHandler[intentReply](t, intentModule, handlerURL(t, "api", "checkout", "intent.ts"), requests)
	if len(replies) != len(requests) {
		t.Fatalf("node answered %d requests, want %d", len(replies), len(requests))
	}
	return replies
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
	ctx, cancel := context.WithTimeout(context.Background(), intentLimit)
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

// TestCheckoutIntentRedirectsEveryMethodToRightApps: GET, POST, PUT, DELETE and OPTIONS with the query get 303 to
// the RightApps checkout with the query kept and the retirement header; POST with no query gets the
// bare target.
func TestCheckoutIntentRedirectsEveryMethodToRightApps(t *testing.T) {
	requests := []intentRequest{
		{Method: "GET", URL: intentBaseURL + intentQuery},
		{Method: "POST", URL: intentBaseURL + intentQuery},
		{Method: "PUT", URL: intentBaseURL + intentQuery},
		{Method: "DELETE", URL: intentBaseURL + intentQuery},
		{Method: "OPTIONS", URL: intentBaseURL + intentQuery},
		{Method: "POST", URL: intentBaseURL},
	}
	replies := runIntent(t, requests)
	for _, reply := range replies[:5] {
		if reply.Status != 303 {
			t.Errorf("%s status %d, want 303", reply.Method, reply.Status)
		}
		if got, want := reply.Headers["location"], intentTarget+intentQuery; got != want {
			t.Errorf("%s location %q, want %q", reply.Method, got, want)
		}
		if got := reply.Headers["x-vr-endpoint"]; got != intentRetired {
			t.Errorf("%s retirement header %q, want %q", reply.Method, got, intentRetired)
		}
	}
	bare := replies[5]
	if bare.Status != 303 {
		t.Errorf("bare POST status %d, want 303", bare.Status)
	}
	if got := bare.Headers["location"]; got != intentTarget {
		t.Errorf("bare POST location %q, want %q", got, intentTarget)
	}
	if got := bare.Headers["x-vr-endpoint"]; got != intentRetired {
		t.Errorf("bare POST retirement header %q, want %q", got, intentRetired)
	}
}
