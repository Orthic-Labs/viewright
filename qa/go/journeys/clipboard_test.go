package journeys

import (
	"os"
	"testing"

	"github.com/bogusyogi/rightkit/qa/go/clipboard"
)

// takeClipboard is the first line of every journey that replaces the system clipboard. The test's
// end puts the earlier text back, but a copied picture or file is lost. So the journey fails as
// BLOCKED before it touches anything, unless VIEWRIGHT_QA_CLIPBOARD=1 says nobody is using the machine.
func takeClipboard(t *testing.T) {
	t.Helper()
	if os.Getenv("VIEWRIGHT_QA_CLIPBOARD") != "1" {
		t.Fatal("BLOCKED: replaces the real clipboard; set VIEWRIGHT_QA_CLIPBOARD=1 on a machine nobody is using")
	}
	earlier := clipboardRead(t)
	t.Cleanup(func() {
		if err := clipboard.Write(earlier); err != nil {
			t.Errorf("put the clipboard's earlier text back: %v", err)
		}
	})
}

// clipboardWrite puts text on the system clipboard, after takeClipboard.
func clipboardWrite(t *testing.T, text string) {
	t.Helper()
	if err := clipboard.Write(text); err != nil {
		t.Fatal(err)
	}
}

// clipboardRead is the text on the system clipboard.
func clipboardRead(t *testing.T) string {
	t.Helper()
	text, err := clipboard.Read()
	if err != nil {
		t.Fatal(err)
	}
	return text
}
