"""Dispatch NGA containers to plugin-owned format adapters."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import TYPE_CHECKING

sys.path.insert(0, str(Path(__file__).resolve().parent))

from nga_providers import cphd, crsd, sicd, sidd

if TYPE_CHECKING:
    from contracts import JsonObject, PathInput, Reader


def family(file_path: PathInput) -> str | None:
    """Identify a supported NGA container without reading sample arrays.

    Args:
        file_path: Local source container to inspect.

    Returns:
        Recognized product kind, or None for another format.
    """
    with open(file_path, "rb") as source:
        magic = source.read(9)
    if magic.startswith(b"CPHD"):
        return "cphd"
    if magic.startswith(b"CRSD"):
        return "crsd"
    if magic.startswith(b"NITF"):
        if sidd.matches(file_path):
            return "sidd"
        from sarpy.io.complex.sicd import SICDDetails
        from sarpy.io.general.base import SarpyIOError

        try:
            details = SICDDetails(file_path)
            details.close()
            return "sicd"
        except (SarpyIOError, ValueError):
            return None
    return None


def matches(file_path: PathInput) -> bool:
    """Report whether this plugin owns the selected container.

    Args:
        file_path: Local source container to inspect.

    Returns:
        Whether a supported NGA product was recognized.
    """
    return family(file_path) is not None


def open_reader(file_path: PathInput, band: int, max_pixels: int) -> Reader:
    """Open a selected NGA product and advertise its exact product type.

    Args:
        file_path: Local source container to open.
        band: One-based measurement or channel selection.
        max_pixels: Host source pixel limit; zero disables the limit.

    Returns:
        An adapter exposing generic scientific source operations.
    """
    name = family(file_path)
    module = {"sicd": sicd, "sidd": sidd, "cphd": cphd, "crsd": crsd}.get(name)
    if module is None:
        raise ValueError("Not a supported NGA imagery product")
    reader = module.open_reader(file_path, band, max_pixels)
    presentation = reader.output_info()
    reader.nova_family = name
    reader.output_info = lambda: {**presentation, "productType": name}
    return reader


def raw_metadata(file_path: str) -> JsonObject:
    """Extract raw metadata through the selected format's own adapter.

    Args:
        file_path: Local source container to inspect.

    Returns:
        Structured raw metadata for the host metadata viewer.
    """
    name = family(file_path)
    module = {"sicd": sicd, "sidd": sidd, "cphd": cphd, "crsd": crsd}.get(name)
    if module is None:
        raise ValueError("Not a supported NGA imagery product")
    return module.raw_metadata(file_path)
