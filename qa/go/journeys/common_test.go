package journeys

import (
	"encoding/json"
	"os"
	"testing"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

func TestMain(m *testing.M) {
	os.Exit(vr.RunSuite(m))
}

// productCommand runs one of viewright-dev's own control commands, such as viewright.window_buttons.
func productCommand(s *vr.Session, name string) json.RawMessage {
	s.T.Helper()
	return s.Command(name)
}
