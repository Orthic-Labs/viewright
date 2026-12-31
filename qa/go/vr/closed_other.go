//go:build !darwin && !windows

package vr

import "errors"

func fileClosed(string) error { return errors.New("unsupported file handle inspection") }
