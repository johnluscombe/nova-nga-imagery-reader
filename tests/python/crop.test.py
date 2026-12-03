"""Native chips preserve pixels and source geometry across NGA imagery families."""

from nga_test_support import ROOT
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from readers.sidd_crop import crop_sidd
import numpy as np
from sarpy.io.complex.sicd import SICDReader
from sarpy.io.product.sidd import SIDDReader
from ribbon.edit.crop import crop_image
from readers import open_image_reader, tiff_decode_guard


class CropTests(unittest.TestCase):
    def test_sicd_chip_preserves_complex_samples_and_absolute_first_pixels(self):
        source = ROOT / "examples/data/sicd/point-target.sicd"
        with tempfile.TemporaryDirectory() as directory:
            rectangle = dict(
                left=4, top=7, width=16, height=12, sourceWidth=128, sourceHeight=128
            )
            result = crop_image(
                str(source), directory, rectangle, open_image_reader, tiff_decode_guard
            )
            with (
                SICDReader(str(source)) as original,
                SICDReader(result["path"]) as cropped,
            ):
                np.testing.assert_array_equal(
                    cropped.read(squeeze=False),
                    original.read(slice(7, 19), slice(4, 20), squeeze=False),
                )
                self.assertEqual(
                    cropped.sicd_meta.ImageData.FirstRow,
                    original.sicd_meta.ImageData.FirstRow + 7,
                )
                self.assertEqual(
                    cropped.sicd_meta.ImageData.FirstCol,
                    original.sicd_meta.ImageData.FirstCol + 4,
                )

    def test_sidd_one_crop_updates_legacy_geographic_footprint(self):
        from sarpy.geometry.geocoords import ecf_to_geodetic
        from sarpy.io.product.sidd import SIDDWriter
        from sarpy.processing.ortho_rectify import PGProjection, NearestNeighborMethod
        from sarpy.processing.sidd.sidd_structure_creation import create_sidd_structure

        with SICDReader(str(ROOT / "examples/data/sicd/point-target.sicd")) as source:
            helper = NearestNeighborMethod(
                source,
                index=0,
                proj_helper=PGProjection(
                    source.sicd_meta, row_spacing=1, col_spacing=1
                ),
            )
            metadata = create_sidd_structure(
                helper,
                np.array([0, 24, 0, 32]),
                product_class="Detected Image",
                pixel_type="MONO8I",
                version=1,
            )
        plane = metadata.Measurement.PlaneProjection
        corners = np.array([[3, 2], [3, 13], [12, 13], [12, 2]])
        offsets = corners - plane.ReferencePoint.Point.get_array()
        expected = ecf_to_geodetic(
            plane.ReferencePoint.ECEF.get_array()
            + offsets[:, 0, None]
            * plane.SampleSpacing.Row
            * plane.ProductPlane.RowUnitVector.get_array()
            + offsets[:, 1, None]
            * plane.SampleSpacing.Col
            * plane.ProductPlane.ColUnitVector.get_array()
        )[:, :2]
        values = np.arange(24 * 32, dtype=np.uint8).reshape(24, 32)
        with tempfile.TemporaryDirectory() as directory:
            original, output = (
                Path(directory) / "source.sidd",
                Path(directory) / "crop.sidd",
            )
            with SIDDWriter(str(original), metadata) as writer:
                writer.write_chip(values)
            with SIDDReader(str(original)) as reader:
                crop_sidd(reader, output, 2, 3, 12, 10)
            with SIDDReader(str(output)) as reader:
                np.testing.assert_array_equal(
                    reader.read(squeeze=False), values[3:13, 2:14]
                )
                footprint = reader.sidd_meta[
                    0
                ].GeographicAndTarget.GeographicCoverage.Footprint
                np.testing.assert_allclose(
                    [[point.Lat, point.Lon] for point in footprint],
                    expected,
                    atol=1e-12,
                )

    def test_invalid_projection_valid_region_and_schema_never_write_a_chip(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "invalid.sidd"
            with SIDDReader(
                str(ROOT / "examples/data/sidd/point-target.sidd")
            ) as original:
                plane = original.sidd_meta[0].Measurement.PlaneProjection
                original.sidd_meta[0].Measurement.PlaneProjection = None
                with self.assertRaisesRegex(ValueError, "plane-projected"):
                    crop_sidd(original, output, 2, 3, 12, 10)
                original.sidd_meta[0].Measurement.PlaneProjection = plane
                valid_data = (
                    original.sidd_meta[0].Measurement.ValidData.get_array().copy()
                )
                original.sidd_meta[0].Measurement.ValidData = np.array(
                    [[50, 50], [50, 60], [60, 50]]
                )
                with self.assertRaisesRegex(ValueError, "no valid SIDD image region"):
                    crop_sidd(original, output, 2, 3, 12, 10)
                original.sidd_meta[0].Measurement.ValidData = valid_data
                with patch(
                    "sarpy.io.xml.base.validate_xml_from_string", return_value=False
                ):
                    with self.assertRaisesRegex(
                        ValueError, "failed XML schema validation"
                    ):
                        crop_sidd(original, output, 2, 3, 12, 10)
            self.assertFalse(output.exists())

    def test_planar_sidd_chip_preserves_intensity_and_projection_reference(self):
        source = ROOT / "examples/data/sidd/point-target.sidd"
        with tempfile.TemporaryDirectory() as directory:
            with SIDDReader(str(source)) as original:
                height, width = original.get_data_size_as_tuple()[0]
                expected = np.array(
                    original.read(slice(3, 13), slice(2, 14), squeeze=False), copy=True
                )
                plane = original.sidd_meta[0].Measurement.PlaneProjection
                point = plane.ReferencePoint.Point.get_array().copy()
                time = plane.TimeCOAPoly(3, 2)
            result = crop_image(
                str(source),
                directory,
                dict(
                    left=2,
                    top=3,
                    width=12,
                    height=10,
                    sourceWidth=width,
                    sourceHeight=height,
                ),
                open_image_reader,
                tiff_decode_guard,
            )
            with SIDDReader(result["path"]) as cropped:
                np.testing.assert_array_equal(cropped.read(squeeze=False), expected)
                plane = cropped.sidd_meta[0].Measurement.PlaneProjection
                np.testing.assert_array_equal(
                    plane.ReferencePoint.Point.get_array(), point - [3, 2]
                )
                self.assertAlmostEqual(plane.TimeCOAPoly(0, 0), time)


if __name__ == "__main__":
    unittest.main()
