package vr

import (
	"errors"
	"os/exec"
)

// macOS permits unlinking open files. Inspect handles before removing them.
func fileClosed(path string) error {
	cmd := exec.Command("/usr/sbin/lsof", "-t", "--", path)
	out, err := cmd.Output()
	if len(out) != 0 {
		return errors.New("file still has an open handle")
	}
	var exit *exec.ExitError
	if errors.As(err, &exit) && exit.ExitCode() == 1 && len(exit.Stderr) == 0 {
		return nil
	}
	return errors.New("cannot inspect file handles")
}
