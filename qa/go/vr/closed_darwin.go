package vr

import (
	"errors"
	"os/exec"
	"slices"
)

// macOS permits unlinking open files. Inspect handles before removing them.
// One lsof reads many files: one each took five minutes for a folder of thousands.
func filesClosed(paths []string) error {
	for batch := range slices.Chunk(paths, 500) {
		cmd := exec.Command("/usr/sbin/lsof", append([]string{"-t", "--"}, batch...)...)
		out, err := cmd.Output()
		if len(out) != 0 {
			return errors.New("a file still has an open handle")
		}
		var exit *exec.ExitError
		if !errors.As(err, &exit) || exit.ExitCode() != 1 || len(exit.Stderr) != 0 {
			return errors.New("cannot inspect file handles")
		}
	}
	return nil
}
