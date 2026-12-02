package repository

import (
	"os"

	"golang.org/x/sys/windows"
)

func lockFile(handle *os.File, write bool) error {
	flags := uint32(windows.LOCKFILE_FAIL_IMMEDIATELY)
	if write {
		flags |= windows.LOCKFILE_EXCLUSIVE_LOCK
	}
	return windows.LockFileEx(windows.Handle(handle.Fd()), flags, 0, 1, 0, &windows.Overlapped{})
}
