"""Vision providers: Ollama (local), Claude (optional) and a fake one for tests."""

from __future__ import annotations

import base64
import os
from typing import Protocol

import httpx

_LANGUAGES = {
    "ca": "Catalan", "de": "German", "en": "English", "es": "Spanish", "eu": "Basque",
    "fr": "French", "gl": "Galician", "it": "Italian", "nl": "Dutch", "pt": "Portuguese",
}  # fmt: skip


def prompt_for(language: str) -> str:
    """Prompt asking for the alt text in the page's language (a BCP 47 tag such as `es-ES`)."""
    name = _LANGUAGES.get(language.split("-")[0].lower(), f"the language with code {language}")
    return (
        f"Describe this image in {name} to use it as accessibility alt text. "
        "One short sentence (125 characters at most), without starting with 'image of'."
    )


class ProviderError(RuntimeError):
    """Failure getting the description from a provider."""


class VisionProvider(Protocol):
    name: str

    def describe(self, image: bytes, mime_type: str, language: str = "en") -> str: ...


class OllamaProvider:
    name = "ollama"

    def __init__(
        self,
        model: str = "moondream",
        host: str = "http://localhost:11434",
        client: httpx.Client | None = None,
    ) -> None:
        self.model = model
        self.host = host.rstrip("/")
        self.client = client or httpx.Client(timeout=120)

    def describe(self, image: bytes, mime_type: str, language: str = "en") -> str:
        try:
            r = self.client.post(
                f"{self.host}/api/generate",
                json={
                    "model": self.model,
                    "prompt": prompt_for(language),
                    "images": [base64.b64encode(image).decode()],
                    "stream": False,
                },
            )
            r.raise_for_status()
        except httpx.HTTPError as e:
            raise ProviderError(f"Ollama is not responding at {self.host}: {e}") from e
        return str(r.json().get("response", "")).strip()


class ClaudeProvider:
    name = "claude"

    def __init__(
        self,
        api_key: str,
        model: str = "claude-haiku-5-5",
        client: httpx.Client | None = None,
    ) -> None:
        self.api_key = api_key
        self.model = model
        self.client = client or httpx.Client(timeout=60)

    def describe(self, image: bytes, mime_type: str, language: str = "en") -> str:
        try:
            r = self.client.post(
                "https://api.anthropic.com/v1/messages",
                headers={"x-api-key": self.api_key, "anthropic-version": "2023-06-01"},
                json={
                    "model": self.model,
                    "max_tokens": 200,
                    "messages": [
                        {
                            "role": "user",
                            "content": [
                                {
                                    "type": "image",
                                    "source": {
                                        "type": "base64",
                                        "media_type": mime_type,
                                        "data": base64.b64encode(image).decode(),
                                    },
                                },
                                {"type": "text", "text": prompt_for(language)},
                            ],
                        }
                    ],
                },
            )
            r.raise_for_status()
        except httpx.HTTPError as e:
            raise ProviderError(f"Error calling the Claude API: {e}") from e
        return "".join(b.get("text", "") for b in r.json().get("content", [])).strip()


class FakeProvider:
    """Returns a fixed text; for tests and trials without a model."""

    name = "fake"

    def __init__(self, text: str = "Test description") -> None:
        self.text = text

    def describe(self, image: bytes, mime_type: str, language: str = "en") -> str:
        return self.text


def create_provider(name: str, model: str | None = None) -> VisionProvider:
    """`auto` uses Claude if ANTHROPIC_API_KEY is set and Ollama otherwise."""
    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if name == "auto":
        name = "claude" if api_key else "ollama"
    if name == "claude":
        if not api_key:
            raise ProviderError("ANTHROPIC_API_KEY is missing to use Claude.")
        return ClaudeProvider(api_key, model or "claude-haiku-5-5")
    if name == "ollama":
        return OllamaProvider(
            model or "moondream", os.environ.get("OLLAMA_HOST", "http://localhost:11434")
        )
    if name in ("fake", "falso"):  # `falso` is the 0.1 name
        return FakeProvider()
    raise ProviderError(f"Unknown provider: {name}")
