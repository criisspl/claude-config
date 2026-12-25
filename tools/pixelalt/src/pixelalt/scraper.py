"""Page and image download and extraction of <img> tags."""

from __future__ import annotations

import re
from dataclasses import dataclass
from urllib.parse import urljoin

import httpx
from bs4 import BeautifulSoup


@dataclass(frozen=True)
class Image:
    """Image found on a page."""

    url: str
    alt: str | None  # None = attribute missing
    decorative: bool = False  # role=presentation/none or aria-hidden
    language: str = "en"  # from <html lang>


def download_html(url: str, client: httpx.Client) -> str:
    response = client.get(url, follow_redirects=True)
    response.raise_for_status()
    return response.text


def page_language(soup: BeautifulSoup) -> str:
    """`<html lang>` of the page; English if it is missing or is not a language tag."""
    root = soup.find("html")
    lang = str(root.get("lang", "")).strip() if root else ""
    return lang if re.fullmatch(r"[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*", lang) else "en"


def extract_images(html: str, base_url: str) -> list[Image]:
    """Returns the unique images in the HTML with an absolute URL."""
    soup = BeautifulSoup(html, "html.parser")
    language = page_language(soup)
    seen: set[str] = set()
    images: list[Image] = []
    for tag in soup.find_all("img"):
        src = tag.get("src")
        if not src or str(src).startswith("data:"):
            continue
        url = urljoin(base_url, str(src))
        if url in seen:
            continue
        seen.add(url)
        alt = tag.get("alt")
        decorative = (
            str(tag.get("role", "")).lower() in {"presentation", "none"}
            or str(tag.get("aria-hidden", "")).lower() == "true"
        )
        images.append(
            Image(
                url=url,
                alt=None if alt is None else str(alt),
                decorative=decorative,
                language=language,
            )
        )
    return images


def download_image(url: str, client: httpx.Client) -> tuple[bytes, str]:
    """Downloads an image and returns (bytes, MIME type)."""
    response = client.get(url, follow_redirects=True)
    response.raise_for_status()
    type = response.headers.get("content-type", "image/jpeg").split(";")[0].strip()
    return response.content, type
