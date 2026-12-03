"""NGA container identification and malformed-coordinate boundaries."""

from nga_test_support import ROOT
import importlib.util
from pathlib import Path
import tempfile
from types import SimpleNamespace as NS
import unittest
from unittest.mock import patch

import numpy as np
from nga_providers import cphd, crsd, sicd, sidd
from readers import cphd_vector_axes, cphd_compression
from readers import cphd as cphd_reader, crsd as crsd_reader
from lxml import etree
from readers.sicd import image_axes as sicd_axes
from readers.sidd import sidd_axes

spec = importlib.util.spec_from_file_location(
    "nga_validation_provider", ROOT / "backend/provider.py"
)
provider = importlib.util.module_from_spec(spec)
spec.loader.exec_module(provider)


class ValidationTests(unittest.TestCase):
    def test_family_detection_requires_the_matching_container(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "source.bin"
            for magic in (b"CPHD", b"CRSD", b"unrelated"):
                source.write_bytes(magic)
                self.assertEqual(cphd.matches(source), magic == b"CPHD")
                self.assertEqual(crsd.matches(source), magic == b"CRSD")
            self.assertFalse(sicd.matches(str(source)))
            self.assertIsNone(provider.family(str(source)))
            for operation, args in [
                (provider.open_reader, (source, 1, 0)),
                (provider.raw_metadata, (source,)),
            ]:
                with self.assertRaisesRegex(ValueError, "Not a supported NGA"):
                    operation(*args)
            source = Path(directory) / "broken.nitf"
            source.write_bytes(b"NITF02.10")
            self.assertTrue(sicd.matches(str(source)))
            self.assertIsNone(provider.family(str(source)))
            with patch("sarpy.io.product.sidd.SIDDDetails", return_value=NS()):
                self.assertFalse(sicd.matches(str(source)))

    def test_non_utf8_extensions_are_preserved_and_handles_are_closed(self):
        for module, details_path in [
            (sicd, "sarpy.io.complex.sicd.SICDDetails"),
            (sidd, "sarpy.io.product.sidd.SIDDDetails"),
        ]:
            closed = []
            details = NS(
                des_segment_sizes=[1],
                get_des_bytes=lambda index: b"\xff",
                nitf_header=NS(to_json=lambda: {}),
                img_headers=[],
                close=lambda: closed.append(True),
            )
            with (
                self.subTest(family=module.__name__),
                patch(details_path, return_value=details),
            ):
                result = module.raw_metadata("source")
                self.assertIn("/w==", result["content"])
                self.assertEqual(closed, [True])

    def test_compressed_block_rejects_invalid_offsets_and_missing_input(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "empty.cphd"
            source.touch()
            for offset, compressed, expected in [(-1, 1, 1), (0, 0, 1), (0, 1, 0)]:
                with self.assertRaisesRegex(ValueError, "dimensions or offsets"):
                    cphd_compression.decompress_signal(
                        source, offset, compressed, expected, "zlib"
                    )
            with self.assertRaisesRegex(ValueError, "Truncated.*block"):
                cphd_compression.decompress_signal(source, 0, 8, 8, "zlib")

    def test_large_irregular_times_do_not_advertise_an_affine_axis(self):
        for values in ([3.0, 2.0, 1.0, 0.0], [0.0, 1.0, 4.0, 5.0]):
            reader = NS(
                read_pvp_variable=lambda field, channel, section=None: (
                    np.array(values)[section]
                    if section is not None
                    else np.array(values)
                )
            )
            with patch.object(cphd_vector_axes, "MAX_COORDINATE_VALUES", 2):
                self.assertEqual(cphd_vector_axes.vector_options(reader, 0, 4), [])

    def test_invalid_reference_points_keep_path_distance_but_omit_view_angles(self):
        positions = np.array([[6378137.0, 0, 0], [6378137.0, 1, 0]])
        for reference in (None, positions):

            def read(field, channel, section=None):
                value = (
                    reference
                    if field == "SRPPos"
                    else positions
                    if field.endswith("Pos")
                    else None
                )
                return value if value is None or section is None else value[section]

            reader = NS(read_pvp_variable=read, cphd_meta=NS())
            options = cphd_vector_axes.vector_options(reader, 0, 2)
            self.assertEqual(
                {entry["id"] for entry in options},
                {"transmit-distance", "receive-distance"},
            )

    def test_compressed_channel_bounds_and_mapping_failure_release_storage(self):
        entry = NS(
            Identifier="channel",
            NumVectors=2,
            NumSamples=3,
            SignalArrayByteOffset=0,
            CompressedSignalSize=8,
        )
        data = NS(SignalCompressionID="zlib", Channels=[entry], SignalArrayFormat="CF8")
        raw = NS(
            cphd_meta=NS(Data=data),
            cphd_header=NS(SIGNAL_BLOCK_SIZE=8, SIGNAL_BLOCK_BYTE_OFFSET=0),
            cphd_details=NS(file_name="source", cphd_version="1.1.0"),
        )
        for target, field, value, message in [
            (data, "SignalArrayFormat", "invalid", "format or dimensions"),
            (entry, "NumVectors", 0, "format or dimensions"),
            (entry, "SignalArrayByteOffset", -1, "exceeds the signal block"),
            (entry, "CompressedSignalSize", 9, "exceeds the signal block"),
        ]:
            previous = getattr(target, field)
            setattr(target, field, value)
            with self.subTest(field=field), self.assertRaisesRegex(ValueError, message):
                cphd_reader.CphdChannelReader(raw, 1)
            setattr(target, field, previous)
        storage = tempfile.TemporaryFile()
        storage.write(b"x")
        storage.flush()
        with patch.object(cphd_reader, "decompress_signal", return_value=storage):
            with self.assertRaises(ValueError):
                cphd_reader.CphdChannelReader(raw, 1)
        self.assertTrue(storage.closed)
        data.SignalCompressionID = None
        raw.get_data_size_as_tuple = lambda: ((2, 3),)
        selected = cphd_reader.CphdChannelReader(raw, 1)
        with self.assertRaisesRegex(ValueError, "index zero"):
            selected.read(slice(None), slice(None), index=1)
        adapted = cphd_reader.complex_metadata(selected)
        self.assertEqual((adapted.ImageData.NumRows, adapted.ImageData.NumCols), (2, 3))
        self.assertIs(adapted.nova_reader, selected)
        with patch.object(cphd_vector_axes, "MAX_COORDINATE_VALUES", 1):
            self.assertIn(
                "Large channel", selected.metadata()["Vector coordinate choices"]
            )

    def test_crsd_header_and_xml_bounds_are_checked_before_array_mapping(self):
        source = ROOT / "examples/data/crsd/synthetic-sar-cf8.crsd"
        reader = crsd_reader.CrsdReader(source)
        try:
            adapted = crsd_reader.complex_metadata(reader)
            self.assertEqual(
                (adapted.ImageData.NumRows, adapted.ImageData.NumCols),
                reader.get_data_size_as_tuple()[0],
            )
            self.assertIs(adapted.received_signal, reader)
        finally:
            reader.close()
        with patch(
            "sarkit.crsd.read_file_header",
            return_value=(None, {"XML_BLOCK_BYTE_OFFSET": -1, "XML_BLOCK_SIZE": 1}),
        ):
            with self.assertRaisesRegex(ValueError, "Invalid or oversized CRSD XML"):
                crsd_reader.CrsdReader(source)
        metadata = NS(
            xmltree=etree.ElementTree(etree.Element("{urn:unregistered}CRSDsar"))
        )
        with patch("sarkit.crsd.Reader", return_value=NS(metadata=metadata)):
            with self.assertRaisesRegex(ValueError, "header and XML schema"):
                crsd_reader.CrsdReader(source)

    def test_receive_channel_xml_rejects_missing_and_malformed_arrays(self):
        reader = crsd_reader.CrsdReader.__new__(crsd_reader.CrsdReader)
        root = etree.Element("CRSDsar")
        with self.assertRaisesRegex(ValueError, "no receive signal"):
            reader._read_channel(root)
        receive = etree.SubElement(etree.SubElement(root, "Data"), "Receive")
        with self.assertRaisesRegex(ValueError, "no receive channels"):
            reader._read_channel(root)
        channel = etree.SubElement(receive, "Channel")
        for key, value in [
            ("ChId", "selected"),
            ("NumVectors", "0"),
            ("NumSamples", "3"),
        ]:
            etree.SubElement(channel, key).text = value
        with self.assertRaisesRegex(ValueError, "dimensions or identifier"):
            reader._read_channel(root)
        channel.find("NumVectors").text = "2"
        etree.SubElement(receive, "SignalArrayFormat").text = "UNKNOWN"
        with self.assertRaisesRegex(ValueError, "signal array format"):
            reader._read_channel(root)
        with self.assertRaisesRegex(ValueError, "first CRSD channel"):
            reader.read(slice(None), slice(None), index=1)
        reader.xml = etree.ElementTree(root)
        etree.SubElement(receive, "NumBytesPVP").text = "0"
        with patch(
            "sarkit.crsd.get_pvp_dtype", return_value=np.dtype([("time", "f8")])
        ):
            with self.assertRaisesRegex(ValueError, "per-vector parameters"):
                reader._map_pvps(receive, channel)

    def test_nonfinite_physical_origins_fall_back_to_pixel_coordinates(self):
        metadata = NS(
            Grid=NS(Type="XRGYCR", Row=NS(SS=1), Col=NS(SS=1)),
            ImageData=NS(FirstRow=0, FirstCol=0, SCPPixel=NS(Row=np.inf, Col=0)),
        )
        self.assertIsNone(sicd_axes(metadata))
        for step, center in [(0, 0), (1, None), (1, np.inf)]:
            metadata = NS(
                Measurement=NS(
                    PlaneProjection=NS(
                        SampleSpacing=NS(Row=step, Col=1),
                        ReferencePoint=NS(Point=NS(Row=center, Col=0)),
                    )
                )
            )
            self.assertIsNone(sidd_axes(metadata))


if __name__ == "__main__":
    unittest.main()
