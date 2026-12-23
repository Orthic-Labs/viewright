package journeys

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

// shellRecoveryPolicy is the page's script policy as the door reports it: whether indirect eval and
// new Function threw, and whether a remote script loaded or was refused, with the refusing directives.
type shellRecoveryPolicy struct {
	Eval     bool `json:"evalRefused"`
	Function bool `json:"functionRefused"`
	Remote   struct {
		Loaded     bool     `json:"loaded"`
		Violations []string `json:"violations"`
	} `json:"remoteScript"`
}

// shellRecoveryReply reads one script_policy answer; ok is false while the answer is not readable yet.
func shellRecoveryReply(s *vr.Session) (shellRecoveryPolicy, json.RawMessage, bool) {
	raw, err := s.Try("script_policy", nil)
	if err != nil {
		return shellRecoveryPolicy{}, nil, false
	}
	var p shellRecoveryPolicy
	return p, raw, json.Unmarshal(raw, &p) == nil
}

// TestPageRefusesEvalAndRemoteScripts is the main page's Content Security Policy: indirect eval and
// new Function throw in the page, and a script from a remote origin is blocked by script-src and
// never loads.
//
// Not covered here, still in Rust: the probe script itself, its injected remote element and the
// page-side error values. The door runs the probe and reports its answer through script_policy.
func TestPageRefusesEvalAndRemoteScripts(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		file := s.Write("docs/a.md", []byte("# Policy\n\nbody\n"))
		s.OpenFile(file)

		first, raw, ok := shellRecoveryReply(s)
		s.Require(ok, "script policy reply: %s", raw)
		s.Require(first.Eval && first.Function, "eval and new Function are refused by the page policy: %s", raw)

		var remote shellRecoveryPolicy
		s.Eventually("the remote script is decided by the page policy", 15*time.Second, func() bool {
			p, _, ok := shellRecoveryReply(s)
			remote = p
			return ok && (p.Remote.Loaded || len(p.Remote.Violations) > 0)
		})
		blocked := false
		for _, v := range remote.Remote.Violations {
			blocked = blocked || strings.HasPrefix(v, "script-src")
		}
		s.Require(!remote.Remote.Loaded && blocked, "the remote script is refused by script-src: %+v", remote)
	})
}
