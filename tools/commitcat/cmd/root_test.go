package cmd

import (
	"bytes"
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/criisspl/claude-config/tools/commitcat/internal/git"
	"github.com/criisspl/claude-config/tools/commitcat/internal/provider"
)

// fakeProvider implements provider.Provider without network.
type fakeProvider struct {
	resp string
	err  error
	diff string
}

func (f *fakeProvider) Generate(_ context.Context, _, diff string) (string, error) {
	f.diff = diff
	return f.resp, f.err
}

func tempRepo(t *testing.T, staged bool) string {
	t.Helper()
	dir := t.TempDir()
	for _, args := range [][]string{
		{"init", "-q"},
		{"config", "user.email", "t@t.test"},
		{"config", "user.name", "t"},
		{"config", "commit.gpgsign", "false"},
	} {
		if out, err := exec.Command("git", append([]string{"-C", dir}, args...)...).CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v: %s", args, err, out)
		}
	}
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("hello\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if staged {
		if out, err := exec.Command("git", "-C", dir, "add", "a.txt").CombinedOutput(); err != nil {
			t.Fatalf("git add: %v: %s", err, out)
		}
	}
	return dir
}

func TestRunPrintsMessage(t *testing.T) {
	dir := tempRepo(t, true)
	f := &fakeProvider{resp: "feat: add a.txt"}
	var out bytes.Buffer
	if err := run(context.Background(), &options{dir: dir}, f, &out); err != nil {
		t.Fatal(err)
	}
	if strings.TrimSpace(out.String()) != "feat: add a.txt" {
		t.Errorf("output: %q", out.String())
	}
	if !strings.Contains(f.diff, "a.txt") {
		t.Errorf("the provider did not receive the diff: %q", f.diff)
	}
}

func TestRunCommit(t *testing.T) {
	dir := tempRepo(t, true)
	if err := run(context.Background(), &options{dir: dir, commit: true}, &fakeProvider{resp: "feat: add a.txt"}, &bytes.Buffer{}); err != nil {
		t.Fatal(err)
	}
	out, err := exec.Command("git", "-C", dir, "log", "-1", "--format=%s").Output()
	if err != nil || strings.TrimSpace(string(out)) != "feat: add a.txt" {
		t.Errorf("log: %q, err %v", out, err)
	}
}

func TestRunNothingStaged(t *testing.T) {
	dir := tempRepo(t, false)
	err := run(context.Background(), &options{dir: dir}, &fakeProvider{resp: "feat: x"}, &bytes.Buffer{})
	if !errors.Is(err, git.ErrNoStaged) {
		t.Fatalf("err = %v", err)
	}
}

func TestRunInvalidReply(t *testing.T) {
	dir := tempRepo(t, true)
	if err := run(context.Background(), &options{dir: dir}, &fakeProvider{resp: "hello world"}, &bytes.Buffer{}); err == nil {
		t.Fatal("expected an error")
	}
}

func TestNewProvider(t *testing.T) {
	noEnv := func(string) string { return "" }
	if _, err := newProvider(&options{provider: "claude"}, noEnv); !errors.Is(err, provider.ErrNoAPIKey) {
		t.Errorf("claude without key: %v", err)
	}
	if p, err := newProvider(&options{provider: "claude"}, func(string) string { return "k" }); err != nil || p == nil {
		t.Errorf("claude with key: %v", err)
	}
	if _, err := newProvider(&options{provider: "ollama"}, noEnv); err != nil {
		t.Errorf("ollama: %v", err)
	}
	if _, err := newProvider(&options{provider: "x"}, noEnv); err == nil {
		t.Error("expected an error for an unknown provider")
	}
}
