"""Page and image download and extraction of <img> tags."""

from __future__ import annotations

from dataclasses import dataclass
from urllib.parse import urljoin

import httpx
from bs4 import BeautifulSoup


@dataclass(frozen=True)
class Imagen:
    """Image found on a page."""

    url: str
    alt: str | None  # None = attribute missing
    decorativa: bool = False  # role=presentation/none or aria-hidden


def descargar_html(url: str, cliente: httpx.Client) -> str:
    respuesta = cliente.get(url, follow_redirects=True)
    respuesta.raise_for_status()
    return respuesta.text


def extraer_imagenes(html: str, url_base: str) -> list[Imagen]:
    """Returns the unique images in the HTML with an absolute URL."""
    sopa = BeautifulSoup(html, "html.parser")
    vistas: set[str] = set()
    imagenes: list[Imagen] = []
    for etiqueta in sopa.find_all("img"):
        src = etiqueta.get("src")
        if not src or str(src).startswith("data:"):
            continue
        url = urljoin(url_base, str(src))
        if url in vistas:
            continue
        vistas.add(url)
        alt = etiqueta.get("alt")
        decorativa = (
            str(etiqueta.get("role", "")).lower() in {"presentation", "none"}
            or str(etiqueta.get("aria-hidden", "")).lower() == "true"
        )
        imagenes.append(
            Imagen(url=url, alt=None if alt is None else str(alt), decorativa=decorativa)
        )
    return imagenes


def descargar_imagen(url: str, cliente: httpx.Client) -> tuple[bytes, str]:
    """Downloads an image and returns (bytes, MIME type)."""
    respuesta = cliente.get(url, follow_redirects=True)
    respuesta.raise_for_status()
    tipo = respuesta.headers.get("content-type", "image/jpeg").split(";")[0].strip()
    return respuesta.content, tipo
