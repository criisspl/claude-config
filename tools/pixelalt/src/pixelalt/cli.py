"""pixelalt CLI."""

from __future__ import annotations

from typing import Annotated

import httpx
import typer
from rich.console import Console
from rich.table import Table

from pixelalt.audit import MESSAGES, Finding, audit
from pixelalt.providers import ProviderError, VisionProvider, create_provider
from pixelalt.scraper import Image, download_html, download_image, extract_images

app = typer.Typer(help="Generates alt text and audits the accessibility of a website's images.")
console = Console()

ProviderOpt = Annotated[
    str, typer.Option("--provider", "--proveedor", "-p", help="ollama, claude, fake or auto.")
]
ModelOpt = Annotated[str | None, typer.Option("--model", "--modelo", "-m", help="Vision model.")]


def create_client() -> httpx.Client:
    return httpx.Client(timeout=30, headers={"User-Agent": "pixelalt/0.1"})


def _get_images(url: str, client: httpx.Client) -> list[Image]:
    try:
        html = download_html(url, client)
    except httpx.HTTPError as e:
        console.print(f"[red]Could not download {url}: {e}[/red]")
        raise typer.Exit(2) from e
    return extract_images(html, url)


def _describe(image: Image, provider: VisionProvider, client: httpx.Client) -> str | None:
    try:
        data, mime_type = download_image(image.url, client)
        return provider.describe(data, mime_type, image.language)
    except (httpx.HTTPError, ProviderError) as e:
        console.print(f"[yellow]No description for {image.url}: {e}[/yellow]")
        return None


def _provider(name: str, model: str | None) -> VisionProvider:
    try:
        return create_provider(name, model)
    except ProviderError as e:
        console.print(f"[red]{e}[/red]")
        raise typer.Exit(2) from e


@app.command()
def generate(url: str, provider: ProviderOpt = "auto", model: ModelOpt = None) -> None:
    """Generates alt text for each image on the URL."""
    prov = _provider(provider, model)
    with create_client() as client:
        images = _get_images(url, client)
        table = Table("Image", "Suggested alt")
        for image in images:
            table.add_row(image.url, _describe(image, prov, client) or "—")
    console.print(table)


@app.command("audit")
def audit_cmd(
    url: str,
    suggest: Annotated[
        bool,
        typer.Option("--suggest", "--sugerir", help="Suggest alt for the images with problems."),
    ] = False,
    provider: ProviderOpt = "auto",
    model: ModelOpt = None,
) -> None:
    """Audits the images on the URL. Exits with code 1 if there are problems."""
    prov = _provider(provider, model) if suggest else None
    with create_client() as client:
        images = _get_images(url, client)
        findings: list[Finding] = audit(images)
        table = Table("Problem", "Image", "Suggested alt")
        for h in findings:
            suggested = _describe(h.image, prov, client) if prov else None
            table.add_row(MESSAGES[h.type], h.image.url, suggested or "")
    console.print(f"{len(images)} images, {len(findings)} with problems.")
    if findings:
        console.print(table)
        raise typer.Exit(1)


# 0.1 command names, still accepted.
app.command("generar", hidden=True)(generate)
app.command("auditar", hidden=True)(audit_cmd)


if __name__ == "__main__":
    app()
