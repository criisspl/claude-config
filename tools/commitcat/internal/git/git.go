// Package git wraps the git calls commitcat needs.
package git

import (
	"bytes"
	"errors"
	"fmt"
	"os/exec"
	"strings"
)

// ErrNoStaged means there are no changes in the staging area.
var ErrNoStaged = errors.New("no staged changes: run `git add` first")

// StagedDiff returns `git diff --staged` in directory dir ("" = current).
func StagedDiff(dir string) (string, error) {
	out, err := run(dir, "diff", "--staged", "--no-color")
	if err != nil {
		return "", err
	}
	if strings.TrimSpace(out) == "" {
		return "", ErrNoStaged
	}
	return out, nil
}

// Commit creates a commit with the given message.
func Commit(dir, msg string) error {
	_, err := run(dir, "commit", "-m", msg)
	return err
}

func run(dir string, args ...string) (string, error) {
	cmd := exec.Command("git", args...)
	cmd.Dir = dir
	var stdout, stderr bytes.Buffer
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("git %s: %w: %s", args[0], err, strings.TrimSpace(stderr.String()))
	}
	return stdout.String(), nil
}
