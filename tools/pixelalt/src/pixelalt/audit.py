"""Accessibility audit rules for alt text."""

from __future__ import annotations

import re
from dataclasses import dataclass
from enum import StrEnum

from pixelalt.scraper import Image


class IssueType(StrEnum):
    MISSING_ALT = "missing-alt"
    EMPTY_ALT = "empty-alt"
    GENERIC_ALT = "generic-alt"


@dataclass(frozen=True)
class Finding:
    type: IssueType
    image: Image


MESSAGES = {
    IssueType.MISSING_ALT: "The alt attribute is missing",
    IssueType.EMPTY_ALT: "empty alt on an image that is not decorative",
    IssueType.GENERIC_ALT: "generic alt that does not describe the image",
}

_GENERIC_WORDS = {
    "image", "img", "imagen", "foto", "fotografia", "fotografía", "photo", "picture",
    "pic", "grafico", "gráfico", "icon", "icono", "logo", "banner", "untitled",
    "sin titulo", "sin título", "placeholder",
}  # fmt: skip
_FILE_NAME = re.compile(r"^[\w\-. ]+\.(jpe?g|png|gif|webp|svg|avif|bmp)$", re.IGNORECASE)
_NUMBERED_GENERIC = re.compile(r"^(image|img|imagen|foto|photo|picture)[\s_\-]*\d*$", re.IGNORECASE)


def is_generic(alt: str) -> bool:
    text = alt.strip().lower()
    return (
        text in _GENERIC_WORDS
        or bool(_FILE_NAME.match(text))
        or bool(_NUMBERED_GENERIC.match(text))
    )


def audit(images: list[Image]) -> list[Finding]:
    findings: list[Finding] = []
    for image in images:
        if image.alt is None:
            findings.append(Finding(IssueType.MISSING_ALT, image))
        elif image.alt.strip() == "":
            if not image.decorative:
                findings.append(Finding(IssueType.EMPTY_ALT, image))
        elif is_generic(image.alt):
            findings.append(Finding(IssueType.GENERIC_ALT, image))
    return findings
