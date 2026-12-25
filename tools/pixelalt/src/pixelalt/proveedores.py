"""Vision providers: Ollama (local), Claude (optional) and a fake one for tests."""

from __future__ import annotations

import base64
import os
from typing import Protocol

import httpx

PROMPT = (
    "Describe this image in English to use it as accessibility alt text. "
    "One short sentence (125 characters at most), without starting with 'image of'."
)


class ErrorProveedor(RuntimeError):
    """Failure getting the description from a provider."""


class ProveedorVision(Protocol):
    nombre: str

    def describir(self, imagen: bytes, tipo_mime: str) -> str: ...


class ProveedorOllama:
    nombre = "ollama"

    def __init__(
        self,
        modelo: str = "moondream",
        host: str = "http://localhost:11434",
        cliente: httpx.Client | None = None,
    ) -> None:
        self.modelo = modelo
        self.host = host.rstrip("/")
        self.cliente = cliente or httpx.Client(timeout=120)

    def describir(self, imagen: bytes, tipo_mime: str) -> str:
        try:
            r = self.cliente.post(
                f"{self.host}/api/generate",
                json={
                    "model": self.modelo,
                    "prompt": PROMPT,
                    "images": [base64.b64encode(imagen).decode()],
                    "stream": False,
                },
            )
            r.raise_for_status()
        except httpx.HTTPError as e:
            raise ErrorProveedor(f"Ollama is not responding at {self.host}: {e}") from e
        return str(r.json().get("response", "")).strip()


class ProveedorClaude:
    nombre = "claude"

    def __init__(
        self,
        api_key: str,
        modelo: str = "claude-haiku-5-5",
        cliente: httpx.Client | None = None,
    ) -> None:
        self.api_key = api_key
        self.modelo = modelo
        self.cliente = cliente or httpx.Client(timeout=60)

    def describir(self, imagen: bytes, tipo_mime: str) -> str:
        try:
            r = self.cliente.post(
                "https://api.anthropic.com/v1/messages",
                headers={"x-api-key": self.api_key, "anthropic-version": "2023-06-01"},
                json={
                    "model": self.modelo,
                    "max_tokens": 200,
                    "messages": [
                        {
                            "role": "user",
                            "content": [
                                {
                                    "type": "image",
                                    "source": {
                                        "type": "base64",
                                        "media_type": tipo_mime,
                                        "data": base64.b64encode(imagen).decode(),
                                    },
                                },
                                {"type": "text", "text": PROMPT},
                            ],
                        }
                    ],
                },
            )
            r.raise_for_status()
        except httpx.HTTPError as e:
            raise ErrorProveedor(f"Error calling the Claude API: {e}") from e
        return "".join(b.get("text", "") for b in r.json().get("content", [])).strip()


class ProveedorFalso:
    """Returns a fixed text; for tests and trials without a model."""

    nombre = "falso"

    def __init__(self, texto: str = "Test description") -> None:
        self.texto = texto

    def describir(self, imagen: bytes, tipo_mime: str) -> str:
        return self.texto


def crear_proveedor(nombre: str, modelo: str | None = None) -> ProveedorVision:
    """`auto` uses Claude if ANTHROPIC_API_KEY is set and Ollama otherwise."""
    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if nombre == "auto":
        nombre = "claude" if api_key else "ollama"
    if nombre == "claude":
        if not api_key:
            raise ErrorProveedor("ANTHROPIC_API_KEY is missing to use Claude.")
        return ProveedorClaude(api_key, modelo or "claude-haiku-5-5")
    if nombre == "ollama":
        return ProveedorOllama(
            modelo or "moondream", os.environ.get("OLLAMA_HOST", "http://localhost:11434")
        )
    if nombre == "falso":
        return ProveedorFalso()
    raise ErrorProveedor(f"Unknown provider: {nombre}")
