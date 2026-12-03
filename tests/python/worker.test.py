"""Exercise the packaged command-line bridge against real source products."""

from nga_test_support import ROOT, TOOLKIT
import importlib.util
import hashlib
import json
import math
import subprocess
import sys
import unittest


class WorkerTests(unittest.TestCase):
    def test_import_does_not_launch_or_rewrite_the_worker(self):
        """The entrypoint may be imported safely without consuming host arguments."""
        before = sys.argv[:]
        spec = importlib.util.spec_from_file_location(
            "reader_worker_import", ROOT / "backend/runtime.py"
        )
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        self.assertEqual(sys.argv, before)
        self.assertTrue(callable(module.main))

    def request(self, *arguments):
        """Run the same bridge used by the host, retaining diagnostic stderr."""
        source = ROOT / "examples/data" / "sicd/synthetic-v1.3.0.sicd"
        result = subprocess.run(
            [
                sys.executable,
                str(ROOT / "dist/backend/runtime.py"),
                str(TOOLKIT),
                str(source),
                *arguments,
            ],
            capture_output=True,
            text=True,
            timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)

    def test_identify_preview_metadata_and_pixels_leave_source_unchanged(self):
        """Validate discovery and source operations through the actual CLI boundary."""
        source = ROOT / "examples/data" / "sicd/synthetic-v1.3.0.sicd"
        before = hashlib.sha256(source.read_bytes()).digest()
        self.assertEqual(self.request("--identify"), "sicd")
        preview = self.request()
        self.assertGreater(preview["width"], 0)
        self.assertGreater(preview["height"], 0)
        self.assertTrue(preview["previewDataUrl"].startswith("data:image/"))
        metadata = self.request("--metadata")
        self.assertIn(metadata["format"], ("xml", "json", "text"))
        self.assertTrue(metadata["content"])
        pixel = self.request("--pixel", "2", "3", "real", "0")
        self.assertTrue(math.isfinite(pixel["value"]))
        self.assertEqual(hashlib.sha256(source.read_bytes()).digest(), before)


if __name__ == "__main__":
    unittest.main()
