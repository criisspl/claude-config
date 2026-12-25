// Package message builds the prompt and validates the generated Conventional Commit.
package message

import (
	"fmt"
	"regexp"
	"strings"
)

// MaxDiffChars caps the diff sent to the model.
const MaxDiffChars = 20000

// SystemPrompt instructs the model.
const SystemPrompt = `You are an assistant that writes commit messages in the Conventional Commits format.
You receive a "git diff --staged". Reply ONLY with the message, with no explanations, quotes or code blocks. Write it in English.
Format: <type>(<optional scope>): <description>
Valid types: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert.
The first line is at most 72 characters, imperative and lowercase. Add a body only if it gives context.`

var header = regexp.MustCompile(`^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([^)\n]+\))?!?: \S.*$`)

// TruncateDiff cuts the diff to MaxDiffChars.
func TruncateDiff(diff string) string {
	if len(diff) <= MaxDiffChars {
		return diff
	}
	return diff[:MaxDiffChars] + "\n[... diff truncated ...]"
}

// Normalize cleans up the model response and checks it is a Conventional Commit.
func Normalize(raw string) (string, error) {
	s := strings.TrimSpace(raw)
	if strings.HasPrefix(s, "```") {
		s = strings.TrimPrefix(s, "```")
		if i := strings.Index(s, "\n"); i >= 0 {
			s = s[i+1:]
		}
		s = strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(s), "```"))
	}
	s = strings.Trim(s, "`\"'")
	s = strings.TrimSpace(s)
	first, _, _ := strings.Cut(s, "\n")
	if !header.MatchString(first) {
		return "", fmt.Errorf("the response is not a Conventional Commit: %q", first)
	}
	return s, nil
}
