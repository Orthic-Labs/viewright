package vr

import (
	"slices"
	"testing"
)

func TestSpotlightDoesNotCountAsAHolderAndTheAppDoes(t *testing.T) {
	spotlight := "p40744\ncmdworker_shared\nf3\nf4\n"
	if held := holders([]byte(spotlight)); len(held) != 0 {
		t.Errorf("Spotlight alone: got %q", held)
	}
	if held := holders([]byte(spotlight + "p7\ncviewright-dev\nf9\n")); !slices.Equal(held, []string{"viewright-dev"}) {
		t.Errorf("Spotlight and the app: got %q", held)
	}
}
