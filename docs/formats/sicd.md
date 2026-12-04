# SICD: complex image samples and NITF metadata

## What the product contains

SICD describes a **formed complex SAR image**. Its complex pixels retain phase;
it is not a PNG brightness image or an unformed phase-history matrix. The products
opened here use NITF to carry image segments and embedded SICD XML in data
extension segments. NITF segmentation and SICD metadata versions are separate
concerns: multiple physical image segments can describe one logical image.

```text
NITF container
├── File header / image subheaders
├── Image segment(s): encoded complex pixels
└── Data extension segment(s): SICD XML and potentially other payloads
    ├── CollectionInfo / Timeline: collection identity and timing
    ├── ImageData: dimensions, pixel type, chip offsets, scene-center pixel
    ├── Grid: row/column directions, spacing, and frequency support
    ├── GeoData / Position / SCPCOA: scene and collection geometry
    ├── ImageFormation / ImageCreation: processing description
    └── Radiometric: optional calibration scale polynomials
```

Important pixel representations exercised by the tests are `RE32F_IM32F`,
`RE16I_IM16I`, and `AMP8I_PHS8I`. The latter is an amplitude/phase encoding with an
amplitude lookup table, not two Cartesian I/Q components. SarPy interprets those
encodings and segmented storage; Nova does not manually reinterpret their bytes.

## Opening and reading

1. [`backend/provider.py`](../../backend/provider.py), `family()`, checks the
   container signature. NITF is checked for SIDD before trying `SICDDetails`;
   the `.nitf` extension alone does not identify a SICD.
2. [`nga_providers/sicd.py`](../../backend/nga_providers/sicd.py), `open_reader()`,
   calls [`readers/sicd.py`](../../backend/readers/sicd.py), `open_reader()`.
   This delegates NITF/XML/pixel decoding to SarPy's `SICDReader`.
3. The provider borrows metadata from `get_sicds_as_tuple()[0]` and wraps the
   reader in Nova's `SourceAdapter` with metadata, axes, calibration, and native
   crop callbacks. The current provider uses the first logical image; it does
   not implement a SICD image selector using the incoming band argument.
4. Shared complex-source operations request source windows from the wrapped
   reader. Preview stretching changes presentation, not the source I/Q values.

This delegation matters when debugging a malformed NITF: low-level segment
assembly is in SarPy; the plugin's own responsibilities start with identification,
interpretation, and optional operations. Successful opening is not a full NITF
or SICD conformance audit.

## Coordinates and calibration

`image_axes()` reads `Grid.Row/Col.SS`, `ImageData.FirstRow/FirstCol`, and
`ImageData.SCPPixel`. For either dimension:

```text
origin_m = (first_source_index - scene_center_pixel) * sample_spacing_m
coordinate_m(i) = origin_m + i * sample_spacing_m
```

`XRGYCR` uses Down-range/Cross-range; `RGAZIM` and `RGZERO` retain an azimuth
qualification; `XCTYAT` uses Cross-track/Along-track. Other grids use neutral
Row distance/Column distance labels. Missing or invalid spacing/center metadata
leaves physical axes unavailable. These are source-grid distances, not a blanket
claim of map-projected coordinates.

[`sicd_calibration.py`](../../backend/readers/sicd_calibration.py) advertises only
quantities with supplied radiometric polynomials and valid scene-center/grid
context: `RCSSFPoly`, `SigmaZeroSFPoly`, `BetaZeroSFPoly`, `GammaZeroSFPoly`.
For power `|z|²`, it evaluates the selected polynomial in physical coordinates
relative to the scene center, including chip offsets, then multiplies power by
the factor. Nonpositive/nonfinite factors become unavailable values. The shared
scaling path handles the corresponding dB representation. A SICD without these
fields does not acquire calibration merely because it is a SICD.

Optional attached JSON coordinate interpretation is separate:
[`src/metadata/sicd.ts`](../../src/metadata/sicd.ts) validates dimensions, grid
labels, offsets, and units before proposing axes. It does not replace SarPy's
native container parser.

## Metadata and writing

The summary selects collection, grid, polarization, formation, and viewing fields.
The provider's `raw_metadata()` returns a JSON document with the NITF file header,
image subheaders, and data extension payloads. Text extensions are decoded as UTF-8;
other payloads go through the host metadata serializer. Raw view therefore
includes container context rather than only the SICD XML.

Native cropping delegates to SarPy `create_chip()`, with row/column limits and
`preserve_nitf_information=True`. The operation is distinct from display-raster
export and from forming a new image from CPHD.

## Tests and references

- [SICD source tests](../../tests/python/sicd-reader.test.py): versions 1.0.0,
  1.0.1, 1.1.0, 1.2.0, 1.2.1, and 1.3.0, sample encodings, calibration, and grids.
- [Product variations](../../tests/python/product-variations.test.py),
  [crop tests](../../tests/python/crop.test.py), and
  [raw metadata](../../tests/python/raw-metadata.test.py).
- [Examples](../../examples/data/README.md), including segmented, integer, and
  amplitude/phase products. Version coverage is a test inventory, not all-vendor
  certification.
- [SarPy reading API](https://sarpy.readthedocs.io/en/latest/examples/reading.html).
