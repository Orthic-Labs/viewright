package journeys

import (
	"encoding/json"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

// productCommand runs one of viewright-dev's own control commands, such as viewright.window_buttons.
func productCommand(s *vr.Session, name string) json.RawMessage {
	s.T.Helper()
	return s.Command(name)
}
