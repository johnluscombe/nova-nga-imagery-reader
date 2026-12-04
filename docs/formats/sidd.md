# SIDD: detected products in an NITF container

## What the product contains

SIDD describes derived SAR imagery intended for exploitation/display. Its pixels
are detected monochrome or color values, not the original complex SAR samples.
The NITF container carries image segments, SIDD XML data extensions, and possibly
associated SICD XML or other extensions. An associated SICD document is metadata;
it does not turn the detected pixels into complex data.

```text
NITF
├── Image segments: monochrome or color derived pixels
└── Data extensions
    ├── SIDD XML: ProductCreation, Display, Measurement, GeoData,
    │            ExploitationFeatures, processing annotations
    └── Optional associated source SICD XML / other extensions
```

`Display.PixelType` identifies the display encoding. The fixtures cover SIDD
versions 1/2/3, monochrome 8/16-bit data, RGB, segmentation, multiple derived
images, and associated SICD metadata. Container segments and logical derived
images must not be counted interchangeably.

## Parser path and selection

[`backend/provider.py`](../../backend/provider.py), `family()`, checks SIDD
before SICD for NITF. [`readers/sidd.py`](../../backend/readers/sidd.py),
`read_details()`, delegates to SarPy `SIDDDetails`; `open_reader()` uses
`SIDDReader`. SarPy owns image-segment organization, pixel decoding, and typed
SIDD XML objects.

[`nga_providers/sidd.py`](../../backend/nga_providers/sidd.py) selects metadata
from `get_sidds_as_tuple()[0]` and returns a detected `SourceAdapter`. The summary
reports first-of-N selection. The public `band` argument is not mapped to other
SIDD images in this adapter: multi-image containers open their first derived
image, not all images in separate widgets.

Shared operations interpret monochrome detected intensity or RGB luminance using
the host's detected path. They must not square stored intensity as though it were
an I/Q amplitude. Color display pixels and scalar analysis are related but not
identical representations; RGB analysis is labeled luminance. No source SAR phase
or RCS calibration is reconstructed from these display values.

## Coordinate interpretation

`sidd_axes()` accepts planar projection metadata with finite positive
`Measurement.PlaneProjection.SampleSpacing` and a finite
`ReferencePoint.Point` pixel. The mapping is:

```text
row_origin_m = -reference_row * row_spacing
column_origin_m = -reference_column * column_spacing
coordinate_m(i) = origin_m + i * spacing
```

The labels are Row distance and Column distance. Nonplanar projections or missing
planar context leave physical axes unavailable; the reader does not silently
reproject imagery. [`src/metadata/sidd.ts`](../../src/metadata/sidd.ts) implements
the separate, validated JSON-sidecar axis interpretation path.

## Native cropping and raw metadata

[`sidd_crop.py`](../../backend/readers/sidd_crop.py), `crop_sidd()`, copies the
first image's metadata, requires a plane projection, and geolocates crop corners
using the original reference point, sample spacing, and product-plane unit
vectors. It updates pixel footprint, shifts the reference pixel and time-of-COA
polynomial, clips valid-data vertices, and updates geographic footprints. Obsolete
downstream-reprocessing metadata is cleared. Adjusted XML must pass the matching
schema before the writer copies pixels in bounded blocks.

This is a crop of an existing derived product. SICD-to-SIDD processing belongs
to the separate SAR Processing plugin.

`raw_metadata()` returns NITF file/image headers and data-extension contents,
including associated SICD XML where present. The summary instead selects product
name/classification, pixel type, planar spacing, and collection information.

## Tests and references

- [SIDD tests](../../tests/python/sidd-reader.test.py),
  [variation tests](../../tests/python/product-variations.test.py),
  [crop tests](../../tests/python/crop.test.py), and
  [metadata tests](../../tests/python/raw-metadata.test.py).
- [Synthetic inventory](../../examples/data/README.md).
- [SarPy product reading](https://sarpy.readthedocs.io/en/latest/examples/reading.html).

Reading a fixture for each version does not establish every optional projection,
pixel-processing chain, or vendor packaging variation.
