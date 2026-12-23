package journeys

import (
	"os"
	"testing"

	"github.com/bogusyogi/rightkit/qa/go/clipboard"
)

// clipboardWrite puts text on the system clipboard. The test's end puts the earlier text back, but
// not a picture or files, so a journey that needs it is skipped unless VIEWRIGHT_QA_CLIPBOARD=1 says
// that nobody is using the machine.
func clipboardWrite(t *testing.T, text string) {
	t.Helper()
	if os.Getenv("VIEWRIGHT_QA_CLIPBOARD") != "1" {
		t.Skip("NOT RUN: replaces the real clipboard; set VIEWRIGHT_QA_CLIPBOARD=1 on a machine nobody is using")
	}
	earlier := clipboardRead(t)
	t.Cleanup(func() {
		if err := clipboard.Write(earlier); err != nil {
			t.Errorf("put the clipboard's earlier text back: %v", err)
		}
	})
	if err := clipboard.Write(text); err != nil {
		t.Fatal(err)
	}
}

// clipboardRead is the text on the system clipboard. Call clipboardWrite first when the app will
// copy something, so that the earlier text comes back.
func clipboardRead(t *testing.T) string {
	t.Helper()
	text, err := clipboard.Read()
	if err != nil {
		t.Fatal(err)
	}
	return text
}
