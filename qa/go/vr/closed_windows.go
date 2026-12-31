package vr

import (
	"errors"
	"syscall"
)

func filesClosed(paths []string) error {
	for _, path := range paths {
		if err := fileClosed(path); err != nil {
			return err
		}
	}
	return nil
}

// Open with no sharing to detect a remaining reader or writer.
func fileClosed(path string) error {
	name, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return errors.New("invalid scratch path")
	}
	h, err := syscall.CreateFile(name, syscall.GENERIC_READ, 0, nil, syscall.OPEN_EXISTING, syscall.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		return errors.New("file cannot be opened exclusively")
	}
	return syscall.CloseHandle(h)
}
