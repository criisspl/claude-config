# pixelalt

Python CLI that, given a URL, downloads the page's images, **audits their accessibility**
(no `alt`, empty `alt` where it shouldn't be, generic `alt`) and **generates alt text** with a local
vision model through [Ollama](https://ollama.com) (`moondream` or `llava`). Claude is an optional
provider if you have an API key. There are no mandatory paid dependencies.

## Installation

Requires Python 3.11+ and [uv](https://docs.astral.sh/uv/).

```bash
uv tool install "git+https://github.com/criisspl/claude-config#subdirectory=tools/pixelalt"
```

To develop: `cd tools/pixelalt && uv sync` and `uv run pixelalt …`.

To generate descriptions with a local model:

```bash
ollama pull moondream   # or llava
```

## Usage

```bash
# Audit (exit code 1 if there are problems)
uv run pixelalt audit https://criisspl.github.io/portfolio/

# Audit and suggest alt for the images with problems
uv run pixelalt audit https://criisspl.github.io/portfolio/ --suggest

# Generate alt for every image
uv run pixelalt generate https://criisspl.github.io/portfolio/ -p ollama -m llava
```

Common options:

| Option | Description |
| --- | --- |
| `-p, --provider` | `ollama`, `claude`, `fake` or `auto` (default: Claude if `ANTHROPIC_API_KEY` exists, otherwise Ollama) |
| `-m, --model` | Vision model (default `moondream` on Ollama, `claude-haiku-5-5` on Claude) |

The alt text is written in the language of the page (`<html lang>`, English if missing). Small local models may ignore it.

The 0.1 names (`auditar`, `generar`, `--sugerir`, `--proveedor`, `--modelo`, `falso`) still work.

Environment variables: `OLLAMA_HOST` (default `http://localhost:11434`) and `ANTHROPIC_API_KEY`
(only for Claude; never store it in repo files).

## Audit rules

- **missing-alt**: the image has no `alt` attribute.
- **empty-alt**: `alt=""` on an image that is not decorative (without `role="presentation"`, `role="none"` or `aria-hidden="true"`).
- **generic-alt**: `image`, `photo`, `logo`, `IMG_2041.jpg`, etc. (Spanish ones such as `imagen` or `foto` too).

## Development

```bash
uv run ruff check
uv run ruff format --check
uv run pytest      # uses a fake provider: no network or Ollama
```

`feature/<name>` branches, Conventional Commits and one PR per change.
