"""Run each reader integration suite in an isolated Python process."""

import os
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
os.environ["NOVA_NGA_TEST_PROVIDER_ONLY"] = "1"
for file in sorted((root / "tests/python").glob("*.test.py")):
    subprocess.run([sys.executable, str(file)], check=True)
