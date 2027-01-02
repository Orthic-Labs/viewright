package window

import (
	"os"
	"testing"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

// One hidden session & one private profile for all journeys of a run.
func TestMain(m *testing.M) { os.Exit(vr.RunSuite(m)) }
