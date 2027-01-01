package vr

import (
	"bufio"
	"bytes"
	"errors"
	"fmt"
	"os/exec"
	"slices"
	"strings"
)

// macOS permits unlinking open files. Inspect handles before removing them.
// One lsof reads many files: one each took five minutes for a folder of thousands.
func filesClosed(paths []string) error {
	for batch := range slices.Chunk(paths, 500) {
		cmd := exec.Command("/usr/sbin/lsof", append([]string{"-F", "c", "--"}, batch...)...)
		out, err := cmd.Output()
		if held := holders(out); len(held) != 0 {
			return fmt.Errorf("a file still has an open handle: %q", held)
		}
		var exit *exec.ExitError
		if err != nil && (!errors.As(err, &exit) || exit.ExitCode() != 1 || len(exit.Stderr) != 0) {
			return errors.New("cannot inspect file handles")
		}
	}
	return nil
}

// holders names the programs in lsof's output, a "c" line each. Spotlight reads every new file when it
// likes, which says nothing about the app, so its workers do not count.
func holders(lsof []byte) []string {
	var names []string
	for lines := bufio.NewScanner(bytes.NewReader(lsof)); lines.Scan(); {
		name, ok := strings.CutPrefix(lines.Text(), "c")
		if ok && !strings.HasPrefix(name, "mdworker") && name != "mds" && name != "mds_stores" {
			names = append(names, name)
		}
	}
	return names
}
