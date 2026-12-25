import httpx
from typer.testing import CliRunner

from pixelalt import cli
from pixelalt.proveedores import ProveedorFalso, ProveedorOllama

HTML = '<img src="/a.png" alt="Cat on a sofa"><img src="/b.png"><img src="/c.png" alt="foto">'


def manejador(request: httpx.Request) -> httpx.Response:
    if request.url.path == "/":
        return httpx.Response(200, text=HTML)
    return httpx.Response(200, content=b"png", headers={"content-type": "image/png"})


def parchear(monkeypatch):
    monkeypatch.setattr(
        cli, "crear_cliente", lambda: httpx.Client(transport=httpx.MockTransport(manejador))
    )
    monkeypatch.setattr(
        cli, "crear_proveedor", lambda nombre, modelo=None: ProveedorFalso("Fake alt")
    )


def test_auditar_detecta_problemas(monkeypatch):
    parchear(monkeypatch)
    r = CliRunner().invoke(cli.app, ["auditar", "https://example.test/"])
    assert r.exit_code == 1
    assert "3 images, 2 with problems" in r.output


def test_auditar_con_sugerencias(monkeypatch):
    parchear(monkeypatch)
    r = CliRunner().invoke(
        cli.app, ["auditar", "https://example.test/", "--sugerir", "-p", "falso"]
    )
    assert "Fake alt" in r.output


def test_generar(monkeypatch):
    parchear(monkeypatch)
    r = CliRunner().invoke(cli.app, ["generar", "https://example.test/", "-p", "falso"])
    assert r.exit_code == 0
    assert "Fake alt" in r.output


def test_ollama_usa_api_generate():
    visto = {}

    def h(request: httpx.Request) -> httpx.Response:
        visto["path"] = request.url.path
        return httpx.Response(200, json={"response": " A cat "})

    prov = ProveedorOllama(cliente=httpx.Client(transport=httpx.MockTransport(h)))
    assert prov.describir(b"x", "image/png") == "A cat"
    assert visto["path"] == "/api/generate"
