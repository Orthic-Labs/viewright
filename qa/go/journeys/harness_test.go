package journeys

import (
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

// The journeys are worth what their waits are worth: a wait whose condition never comes true must
// fail the journey. right-ctl answers such a wait with ok and matched=false, which reads like success.
func TestAConditionThatNeverComesTrueFailsTheJourney(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		const missing = `[data-qa="no-such-element"]`
		for _, c := range []struct {
			name string
			want string // in the failure's own words
			step func(*vr.Session)
		}{
			{"a missing element, present", "is not present", func(s *vr.Session) { s.WaitFor(missing, "present", 2*time.Second) }},
			{"a missing element, visible", "is not visible", func(s *vr.Session) { s.WaitFor(missing, "visible", 2*time.Second) }},
			{"an element that stays, absent", "is not absent", func(s *vr.Session) { s.WaitFor(vr.Workspace, "absent", 2*time.Second) }},
			{"a text that never shows", "not \"never\"", func(s *vr.Session) { s.WaitText(vr.Workspace, "never", 2*time.Second) }},
			{"a check that never holds", "not within", func(s *vr.Session) {
				s.Eventually("the missing element shows", 2*time.Second, func() bool { return s.Exists(missing) })
			}},
			{"a thing that must not happen and does", "happened within", func(s *vr.Session) {
				s.Never("the workspace shows", 2*time.Second, func() bool { return s.Exists(vr.Workspace) })
			}},
		} {
			if words := s.Refused(c.step); !strings.Contains(words, c.want) {
				t.Errorf("%s: want a failure with %q, got %q", c.name, c.want, words)
			}
		}
		// The other way round, so that a wait which always fails does not pass here.
		if words := s.Refused(func(s *vr.Session) {
			s.WaitFor(vr.Workspace, "present", 10*time.Second)
			s.WaitFor(missing, "absent", 10*time.Second)
		}); words != "" {
			t.Errorf("waits that hold failed: %s", words)
		}
	})
}
