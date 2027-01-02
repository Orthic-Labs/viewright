package engine

import "testing"

func TestWindowStartsInOpaquePaper(t *testing.T) {
	equal(t, "colour", answer[string](start(t), "window.background", nil), "FFF7F3EC")
}
