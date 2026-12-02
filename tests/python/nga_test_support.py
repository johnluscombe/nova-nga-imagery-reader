"""Locate an explicitly injected Nova toolkit for reader integration tests."""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PLUGIN = ROOT if (ROOT / "plugin.json").is_file() else ROOT / "dist"
TOOLKIT = Path(
    os.environ.get(
        "NOVA_SCIENTIFIC_TOOLKIT",
        ROOT.parent / "nova/src-electron/electron-assets/scientific/backend",
    )
).resolve()
if not (TOOLKIT / "reader.py").is_file():
    raise RuntimeError(
        "Set NOVA_SCIENTIFIC_TOOLKIT to Nova's scientific/backend directory for integration tests"
    )
sys.path.insert(0, str(TOOLKIT))
os.environ["NOVA_SCIENTIFIC_PLUGIN_DIRECTORIES"] = str(PLUGIN)

if os.environ.get("NOVA_NGA_TEST_PROVIDER_ONLY") == "1":
    from readers.registry import set_provider_directory

    set_provider_directory(str(PLUGIN))
