# CPHD: channels, per-vector parameters, and complex signals

## On-disk organization

CPHD holds compensated phase history **before image formation**. Rows are vectors
and columns are samples within a vector. A recognizable preview is not evidence
that those axes are ground range and azimuth.

```text
CPHD version line and textual file header
├── XML block: collection, domain, channels, PVP layout, support descriptions
├── PVP block: one declared record per source vector and channel
├── Support block: optional ancillary arrays
└── Signal block: channel arrays or compressed channel byte sequences
```

In 1.x, header fields locate blocks by absolute byte offsets and sizes. XML
`Data.Channels` supplies each channel's `Identifier`, `NumVectors`, `NumSamples`,
`PVPArrayByteOffset`, and `SignalArrayByteOffset`. Channel offsets are relative to
the corresponding block, not the start of the file. `NumBytesPVP` and `PVP` field
layouts describe the per-vector record stride and contents. Compressed arrays
also declare `CompressedSignalSize` and a product-defined `SignalCompressionID`.

| Representation | Stored components per complex sample               |
| -------------- | -------------------------------------------------- |
| CF8            | Two big-endian float32 values, real then imaginary |
| CI4            | Two big-endian signed int16 values                 |
| CI2            | Two signed int8 values                             |

The corresponding uncompressed byte count is `vectors × samples × bytes/sample`.
The PVP and signal arrays are different structures: PVP rows describe signal rows,
not additional image bands. Ancillary support arrays are part of the format but
are not all exposed as selectable images by this reader.

Legacy 0.3 uses a different metadata model, vector-block bookkeeping, and sample
names such as `RE32F_IM32F`. SarPy handles that distinction; do not apply 1.x header
or channel assumptions to it. Tests cover 0.3.0, 1.0.0, 1.0.1, and 1.1.0.

## Open, select, and decode

[`backend/provider.py`](../../backend/provider.py) identifies CPHD by magic.
[`nga_providers/cphd.py`](../../backend/nga_providers/cphd.py) delegates to
[`readers/cphd.py`](../../backend/readers/cphd.py), `open_reader()`, which opens
SarPy `CPHDReader` and wraps it in `CphdChannelReader`.

The public selection is one-based. `CphdChannelReader` validates it, remembers the
zero-based raw channel index, and presents that channel as image zero to the
shared toolkit. Dimensions and PVP reads belong to that channel; two channels
need not have equal dimensions. `output_info()` returns the selected band, count,
names, and coordinate choices for Nova's generic UI and workspace persistence.

For uncompressed products, `read()` delegates windowed complex decoding and AmpSF
application to SarPy. For compressed 1.x products it:

1. Gets dimensions and encoding from channel XML rather than the compressed
   byte-array shape reported by the raw reader.
2. Checks channel offsets/sizes against `SIGNAL_BLOCK_SIZE` and computes the exact
   expanded I/Q size.
3. Calls [`cphd_compression.py`](../../backend/readers/cphd_compression.py),
   `decompress_signal()`, to stream only the selected channel into a temporary file.
4. Maps the expanded `(vectors, samples, 2)` array using the declared component
   dtype. A source read copies requested components into complex samples and
   applies that vector's `AmpSF` once when present.
5. Closes mappings, temporary storage, and the borrowed SarPy reader on completion.

The supported identifiers/aliases are GZIP/GZ, ZLIB, DEFLATE/RAW-DEFLATE,
BZIP2/BZ2, and XZ/LZMA, case-insensitive. These mean a single ordinary lossless
stream over interleaved I/Q. They are supported conventions, not a universal
interpretation of every product-defined compression identifier. Unknown codecs,
truncation, trailing bytes, and expanded-size mismatches fail explicitly. Decode
buffers are bounded to 1 MiB and LZMA state to 256 MiB, but decoded temporary disk
space is proportional to the full selected channel, even for a small preview.

## Sample-domain coordinates

`Global.DomainType` determines what `SC0` and `SCSS` mean:

```text
sample_coordinate(vector, sample) = SC0(vector) + sample * SCSS(vector)
FX:  transmit-frequency coordinate, stored in Hz
TOA: relative arrival-time coordinate, stored in seconds
```

[`cphd_coordinates.py`](../../backend/readers/cphd_coordinates.py), `sample_axis()`,
chooses readable frequency/time units. A single image-wide affine sample axis is
advertised **only when every vector has exactly the same SC0/SCSS mapping**; the
reader checks this in blocks of 65,536 vectors. If mappings vary, the image stays
indexed by samples, while a horizontal slice or hovered pixel can still report
its own row's true coordinate. The viewer is not resampling a ragged physical grid.

[`cphd_vector_axes.py`](../../backend/readers/cphd_vector_axes.py) derives optional
vector coordinates from selected-channel PVPs:

- elapsed transmit/receive time from TxTime/RcvTime, relative to the first vector;
- transmitter/receiver path distance from cumulative ECEF chord lengths;
- transmitter/receiver elevation and unwrapped azimuth at the SRP in local WGS84
  east/north/up coordinates;
- bistatic angle from transmitter and receiver look directions when declared
  bistatic and supported by valid positions.

Regular coordinates use origin/spacing. Irregular coordinate tables are bounded
to 32,768 vectors; larger channels retain index choices and validated regular
elapsed-time coordinates, without allocating unbounded path/angle tables.
Missing or invalid PVP context omits the affected choice. Viewing angle is not
interchangeable with an along-track distance or a time axis.

## Metadata, meaning, and boundaries

Summary metadata selects collection identity, mono/bistatic type, domain, version,
encoding, compression, and channel. `raw_metadata()` obtains the embedded XML via
`CPHDDetails.get_cphd_bytes()`. PVP **layout** is in XML; full numerical PVP tables
live in the separate binary block and are not dumped by the raw XML view.

Complex scaling operates on decoded source samples. The reader does not form an
image, infer radiometric calibration, or turn time/frequency coordinates into a
map. Form SICD and its narrower supported signal models belong to SAR Processing;
reader acceptance must not be used as an image-formation compatibility guarantee.

## Tests and references

- [CPHD numerical/container tests](../../tests/python/cphd-reader.test.py): versions,
  I/Q formats, AmpSF, compression, channels, domains, and geometry-derived axes.
- [Channel GUI tests](../../tests/e2e/products/cphd-channels.spec.ts),
  [raw metadata tests](../../tests/python/raw-metadata.test.py), and
  [example inventory](../../examples/data/README.md).
- [Support audit](../cphd-support-audit.md): explicit completeness limits.
- [SarPy phase-history reading](https://sarpy.readthedocs.io/en/latest/examples/reading.html)
  and [CPHD Data fields](https://sarpy.readthedocs.io/en/latest/io/phase_history/cphd1_elements/data.html).
