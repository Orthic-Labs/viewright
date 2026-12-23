package functions

import (
	"reflect"
	"testing"
)

// latestModule runs the real handler with an in-memory counter store and a recorded upstream that always
// answers a manifest. Its rules are tested in RightKit; this checks what ViewRight configures.
const latestModule = `
const [handlerURL, requestsJSON] = process.argv.slice(1);
const { onRequestGet, onRequestOptions } = await import(handlerURL);
const counters = new Map();
const LICENSES = { get: async (k) => counters.get(k) ?? null, put: async (k, v) => { counters.set(k, v); } };
for (const r of JSON.parse(requestsJSON)) {
  const upstream = [];
  globalThis.fetch = async (url, init) => {
    const headers = {};
    for (const [name, value] of new Headers(init.headers)) headers[name] = value;
    upstream.push({ url: String(url), headers });
    return new Response("{}");
  };
  const request = new Request("https://viewright.cc/releases/latest.json" + (r.query ?? ""), { method: r.method, headers: r.headers });
  const response = await (r.method === "OPTIONS" ? onRequestOptions : onRequestGet)({ request, env: { LICENSES } });
  console.log(JSON.stringify({ status: response.status, allowOrigin: response.headers.get("Access-Control-Allow-Origin"), upstream }));
}
`

type latestRequest struct {
	Method  string            `json:"method"`
	Query   string            `json:"query,omitempty"`
	Headers map[string]string `json:"headers,omitempty"`
}

type latestCall struct {
	URL     string            `json:"url"`
	Headers map[string]string `json:"headers"`
}

type latestReply struct {
	Status      int          `json:"status"`
	AllowOrigin string       `json:"allowOrigin"`
	Upstream    []latestCall `json:"upstream"`
}

func runLatest(t *testing.T, requests []latestRequest) []latestReply {
	t.Helper()
	replies := runHandler[latestReply](t, latestModule, handlerURL(t, "releases", "latest.json.ts"), requests)
	if len(replies) != len(requests) {
		t.Fatalf("node answered %d requests, want %d", len(replies), len(requests))
	}
	return replies
}

// TestLatestJSONAsksTheLicenceAPI: a token goes to the licence API with ViewRight's headers and the platform;
// a request without one, or with something else in its place, never does.
func TestLatestJSONAsksTheLicenceAPI(t *testing.T) {
	replies := runLatest(t, []latestRequest{
		{Method: "GET"},
		{Method: "GET", Headers: map[string]string{"Authorization": "Basic x"}},
		{Method: "GET", Query: "?platform=darwin-aarch64", Headers: map[string]string{"Authorization": "Bearer t", "X-ViewRight-Device": "d"}},
	})
	if got := replies[0]; got.Status != 204 || len(got.Upstream) != 0 {
		t.Errorf("no Authorization: %+v, want 204 and no upstream call", got)
	}
	if got := replies[1]; got.Status != 401 || len(got.Upstream) != 0 {
		t.Errorf("malformed Authorization: %+v, want 401 and no upstream call", got)
	}
	want := []latestCall{{
		URL:     "https://api.orthiclabs.com/releases/latest.json?platform=darwin-aarch64",
		Headers: map[string]string{"authorization": "Bearer t", "x-viewright-app": "viewright", "x-viewright-device": "d"},
	}}
	if got := replies[2]; got.Status != 200 || !reflect.DeepEqual(got.Upstream, want) {
		t.Errorf("token: %+v, want 200 and upstream %+v", got, want)
	}
}

// TestLatestJSONEchoesOnlyViewRightOrigins: the site and the app's own pages may read the answer; the opaque
// null origin, a local page and any other site may not.
func TestLatestJSONEchoesOnlyViewRightOrigins(t *testing.T) {
	const site = "https://viewright.cc"
	cases := []struct{ origin, want string }{
		{site, site},
		{"https://www.viewright.cc", "https://www.viewright.cc"},
		{"tauri://localhost", "tauri://localhost"},
		{"null", site},
		{"http://localhost:8080", site},
		{"https://evil.example", site},
	}
	var requests []latestRequest
	for _, c := range cases {
		requests = append(requests, latestRequest{Method: "OPTIONS", Headers: map[string]string{"Origin": c.origin}})
	}
	for i, reply := range runLatest(t, requests) {
		if reply.Status != 204 || reply.AllowOrigin != cases[i].want {
			t.Errorf("origin %q: status %d, allowed %q; want 204 and %q", cases[i].origin, reply.Status, reply.AllowOrigin, cases[i].want)
		}
	}
}
