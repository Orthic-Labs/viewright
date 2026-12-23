package journeys

import (
	"os"
	"testing"

	"github.com/bogusyogi/rightkit/qa/go/clipboard"
	"github.com/bogusyogi/viewright/qa/go/vr"
)

// takeClipboard is the first line of every journey that replaces the system clipboard. The test's
// end puts the earlier text back; Save refuses a picture or a file before anything changes. A person
// who copies something during the run would still lose it, so the journey fails as BLOCKED unless
// VIEWRIGHT_QA_CLIPBOARD=1 says nobody is using the machine.
func takeClipboard(t testing.TB) {
	t.Helper()
	vr.Wanted(t)
	if os.Getenv("VIEWRIGHT_QA_CLIPBOARD") != "1" {
		t.Fatal("BLOCKED: replaces the real clipboard; set VIEWRIGHT_QA_CLIPBOARD=1 on a machine nobody is using")
	}
	earlier, err := clipboard.Save()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := clipboard.Write(earlier); err != nil {
			t.Errorf("put the clipboard's earlier text back: %v", err)
		}
	})
}

// clipboardWrite puts text on the system clipboard, after takeClipboard.
func clipboardWrite(t testing.TB, text string) {
	t.Helper()
	if err := clipboard.Write(text); err != nil {
		t.Fatal(err)
	}
}

// clipboardRead is the text on the system clipboard.
func clipboardRead(t testing.TB) string {
	t.Helper()
	text, err := clipboard.Read()
	if err != nil {
		t.Fatal(err)
	}
	return text
}
