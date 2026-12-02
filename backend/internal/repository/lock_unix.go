//go:build unix

package repository

import (
	"os"
	"syscall"
)

func lockFile(handle *os.File, write bool) error {
	mode := syscall.LOCK_SH
	if write {
		mode = syscall.LOCK_EX
	}
	return syscall.Flock(int(handle.Fd()), mode|syscall.LOCK_NB)
}
