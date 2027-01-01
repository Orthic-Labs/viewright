//go:build !darwin && !windows

package vr

import "errors"

func filesClosed([]string) error { return errors.New("unsupported file handle inspection") }
