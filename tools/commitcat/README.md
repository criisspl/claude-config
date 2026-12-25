# commitcat 🐱

Go CLI that reads `git diff --staged` and proposes a message in the [Conventional Commits](https://www.conventionalcommits.org/en/) format.

Two providers:

- **Ollama** (default): a local model, without sending code outside your machine.
- **Claude** (optional): Anthropic API, only if you set `ANTHROPIC_API_KEY`.

## Installation

With Go:

```sh
go install github.com/criisspl/claude-config/tools/commitcat@latest
```

From source:

```sh
git clone https://github.com/criisspl/claude-config && cd claude-config/tools/commitcat
go build -o commitcat .
```

## Usage

```sh
git add .
commitcat                 # prints the proposed message
commitcat --commit        # also creates the commit
commitcat -m qwen2.5-coder   # another Ollama model
```

With Claude:

```sh
export ANTHROPIC_API_KEY=...
commitcat --provider claude
```

> With `--provider claude` the staged diff is sent to the Anthropic API.

### Flags

| Flag | Description | Default |
|---|---|---|
| `-p, --provider` | `ollama` or `claude` | `ollama` |
| `-m, --model` | model | `llama3.2` (Ollama) / `claude-haiku-5-5` (Claude) |
| `--ollama-url` | Ollama server URL | `http://localhost:11434` |
| `-c, --commit` | create the commit | `false` |
| `--dir` | repo directory | current |

Variables: `ANTHROPIC_API_KEY` (key), `ANTHROPIC_BASE_URL` (optional, for proxies).

Before using Ollama: install it, start `ollama serve` and download the model (`ollama pull llama3.2`).

## Development

```sh
go vet ./...
go test ./...   # uses a fake provider: no network or Ollama needed
```

Architecture: the `Provider` interface (`internal/provider`) has the `Ollama` and `Claude` implementations; `internal/message` builds the prompt and validates the format; `internal/git` wraps git.

`feature/<name>` branches, Conventional Commits and one PR per change. Releases with [goreleaser](https://goreleaser.com) when a `v*` tag is pushed.

## License

To be decided.
