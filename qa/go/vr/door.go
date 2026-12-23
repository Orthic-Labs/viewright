// Package vr drives ViewRight's test entry (viewright-dev) from outside, through `right-ctl qa`.
// The door takes no page script: a check reads what the door answers, or the bytes on disk.
package vr

import "encoding/json"

// Door is one open session of the app's private dev entry. Closing it ends the app and puts the
// user's data back.
type Door interface {
	// Do sends one order and returns its reply. A refused order is an error.
	Do(method string, params map[string]any) (json.RawMessage, error)
	// OpenFile hands a document to the running app, as the system does for a double-clicked file.
	OpenFile(path string) error
	// Restart ends the app and starts it again on the data the session has now.
	Restart() error
	// Close ends the session. It fails unless the restore is verified.
	Close() error
}
