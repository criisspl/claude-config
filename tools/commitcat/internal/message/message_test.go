package message

import (
	"strings"
	"testing"
)

func TestNormalize(t *testing.T) {
	cases := []struct {
		nombre, in, want string
		wantErr          bool
	}{
		{"simple", "feat: add --commit flag", "feat: add --commit flag", false},
		{"scope", "fix(git): fix empty diff\n\nbody", "fix(git): fix empty diff\n\nbody", false},
		{"code block", "```\nchore: update deps\n```", "chore: update deps", false},
		{"quotes", "\"docs: improve readme\"", "docs: improve readme", false},
		{"breaking", "feat(api)!: change signature", "feat(api)!: change signature", false},
		{"invalid type", "update: something", "", true},
		{"no description", "feat:", "", true},
		{"empty", "  ", "", true},
		{"prose", "Here is the message: feat: x", "", true},
	}
	for _, c := range cases {
		t.Run(c.nombre, func(t *testing.T) {
			got, err := Normalize(c.in)
			if (err != nil) != c.wantErr {
				t.Fatalf("err = %v, wantErr = %v", err, c.wantErr)
			}
			if got != c.want {
				t.Errorf("got %q, want %q", got, c.want)
			}
		})
	}
}

func TestTruncateDiff(t *testing.T) {
	if got := TruncateDiff("short"); got != "short" {
		t.Errorf("should not truncate: %q", got)
	}
	largo := strings.Repeat("a", MaxDiffChars+10)
	got := TruncateDiff(largo)
	if !strings.HasSuffix(got, "[... diff truncated ...]") || len(got) > MaxDiffChars+50 {
		t.Errorf("wrong truncation (len %d)", len(got))
	}
}
