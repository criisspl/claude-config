import json

import httpx
import pytest
from typer.testing import CliRunner

from pixelalt import cli
from pixelalt.providers import FakeProvider, OllamaProvider

HTML = '<img src="/a.png" alt="Cat on a sofa"><img src="/b.png"><img src="/c.png" alt="foto">'


def handler(request: httpx.Request) -> httpx.Response:
    if request.url.path == "/":
        return httpx.Response(200, text=HTML)
    return httpx.Response(200, content=b"png", headers={"content-type": "image/png"})


def patch(monkeypatch):
    monkeypatch.setattr(
        cli, "create_client", lambda: httpx.Client(transport=httpx.MockTransport(handler))
    )
    monkeypatch.setattr(cli, "create_provider", lambda name, model=None: FakeProvider("Fake alt"))


def test_audit_finds_problems(monkeypatch):
    patch(monkeypatch)
    r = CliRunner().invoke(cli.app, ["audit", "https://example.test/"])
    assert r.exit_code == 1
    assert "3 images, 2 with problems" in r.output


def test_audit_with_suggestions(monkeypatch):
    patch(monkeypatch)
    r = CliRunner().invoke(cli.app, ["audit", "https://example.test/", "--suggest", "-p", "fake"])
    assert "Fake alt" in r.output


def test_generate(monkeypatch):
    patch(monkeypatch)
    r = CliRunner().invoke(cli.app, ["generate", "https://example.test/", "-p", "fake"])
    assert r.exit_code == 0
    assert "Fake alt" in r.output


def test_ollama_uses_api_generate():
    seen = {}

    def h(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        return httpx.Response(200, json={"response": " A cat "})

    prov = OllamaProvider(client=httpx.Client(transport=httpx.MockTransport(h)))
    assert prov.describe(b"x", "image/png") == "A cat"
    assert seen["path"] == "/api/generate"


def test_old_spanish_names_still_work(monkeypatch):
    patch(monkeypatch)
    r = CliRunner().invoke(
        cli.app, ["auditar", "https://example.test/", "--sugerir", "--proveedor", "falso"]
    )
    assert "Fake alt" in r.output
    r = CliRunner().invoke(cli.app, ["generar", "https://example.test/", "-p", "falso"])
    assert r.exit_code == 0


@pytest.mark.parametrize(
    ("html", "language"),
    [('<html lang="es"><img src="/a.png"></html>', "Spanish"), ('<img src="/a.png">', "English")],
)
def test_alt_is_requested_in_the_page_language(monkeypatch, html, language):
    prompts = []

    def h(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/generate":
            prompts.append(json.loads(request.content)["prompt"])
            return httpx.Response(200, json={"response": "x"})
        if request.url.path == "/":
            return httpx.Response(200, text=html)
        return httpx.Response(200, content=b"png", headers={"content-type": "image/png"})

    client = httpx.Client(transport=httpx.MockTransport(h))
    monkeypatch.setattr(cli, "create_client", lambda: client)
    monkeypatch.setattr(
        cli, "create_provider", lambda name, model=None: OllamaProvider(client=client)
    )
    CliRunner().invoke(cli.app, ["generate", "https://example.test/"])
    assert prompts and f"in {language} " in prompts[0]
