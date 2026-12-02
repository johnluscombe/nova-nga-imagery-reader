"""Reader-owned raw metadata extraction preserves original source structures."""

from nga_test_support import ROOT, PLUGIN, TOOLKIT
import json
import unittest
from readers.registry import raw_metadata, set_provider_directory
import readers.registry as registry


class RawMetadataTests(unittest.TestCase):
    def tearDown(self):
        """Restore provider discovery after each source read."""
        registry._provider_directory = None

    def read(self, family, sample):
        """Read source metadata without changing the product bytes."""
        set_provider_directory(str(PLUGIN))
        source = ROOT / "examples/data" / sample
        before = source.read_bytes()
        result = raw_metadata(source)
        self.assertEqual(source.read_bytes(), before)
        return result

    def test_original_cphd_xml_and_pvp_structure(self):
        from sarpy.io.phase_history.cphd import CPHDDetails

        result = self.read("cphd", "cphd/synthetic-irregular.cphd")
        details = CPHDDetails(str(ROOT / "examples/data/cphd/synthetic-irregular.cphd"))
        try:
            self.assertEqual(result["content"].encode(), details.get_cphd_bytes())
            self.assertIn("<PVP>", result["content"])
        finally:
            details.close()

    def test_all_nitf_metadata_extensions_and_headers(self):
        for family, sample in (
            ("sicd", "sicd/point-target.sicd"),
            ("sidd", "sidd/synthetic-multiple-images.nitf"),
        ):
            with self.subTest(family=family):
                result = json.loads(self.read(family, sample)["content"])
                self.assertIn("NITF file header", result)
                self.assertGreater(len(result["Image headers"]), 0)
                self.assertGreaterEqual(
                    len(result["Data extensions"]), 1 if family == "sicd" else 3
                )
                self.assertIn("<SICD", " ".join(result["Data extensions"]))

    def test_source_structure(self):
        """Preserve the reader's native metadata representation."""
        self.assertIn("<", self.read("crsd", "crsd/synthetic.crsd")["content"])


if __name__ == "__main__":
    unittest.main()
