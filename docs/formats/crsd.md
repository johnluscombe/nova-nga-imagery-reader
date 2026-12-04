# CRSD: received signals and binary PVP records

## Product structure and supported subset

CRSD describes compensated radar signal data. Its receive matrix is not a formed
SAR image, and its sample dimension is not automatically a frequency axis.
The format distinguishes SAR, receive-only, and transmit-only products.

```text
CRSDsar/1.0 or CRSDrcv/1.0 header
├── Text header: block sizes and absolute byte offsets
├── XML: Data/Receive, channel descriptors, PVP layout, collection annotations
├── PVP block: per-vector records, including AmpSF
├── Signal block: receive-channel I/Q arrays
└── Other product-dependent blocks/metadata, outside the exposed receive matrix
```

This implementation accepts `CRSDsar/1.0` and `CRSDrcv/1.0` and exposes the
**first uncompressed receive channel only**. A transmit-only product, an older
draft/version, or compressed receive signal arrays is rejected. Extra channels
are counted and identified in metadata but are not selectable in this provider.

## How Nova parses it

[`backend/provider.py`](../../backend/provider.py) recognizes `CRSD` magic and
[`nga_providers/crsd.py`](../../backend/nga_providers/crsd.py) constructs
[`readers/crsd.py`](../../backend/readers/crsd.py), `CrsdReader`. Unlike the SICD
adapter, this reader explicitly maps signal and PVP blocks itself, using SARkit
for header/XML interpretation and dtype construction.

1. `_read_container()` checks the bounded ASCII version line. It calls SARkit
   `read_file_header()`, obtains the actual file size, and validates the XML block's
   absolute offset and size (positive and at most 32 MiB).
2. SARkit `Reader` supplies the XML tree. The plugin checks XML root name and
   namespace version against the supported header. This identity check is **not**
   a full XSD/consistency validation pass.
3. `_read_channel()` requires `Data/Receive`, rejects `SignalCompression`, selects
   its first `Channel`, and reads `ChId`, `NumVectors`, `NumSamples`, and relative
   signal/PVP array offsets. Dimensions must be positive and identifiers present.
4. `SignalArrayFormat` must be CF8, CI4, or CI2. SARkit's binary format helper
   builds a big-endian dtype, then `_map_array()` maps the signal array read-only.
5. `_map_pvps()` derives field offsets with `get_pvp_dtype(xml)`. The declared
   `NumBytesPVP` may include padding, but cannot be smaller than the derived layout;
   AmpSF must exist. A new structured dtype retains the actual record stride.
6. `read()` copies only requested vectors/samples. CF8 becomes complex128; CI4/CI2
   combine signed real/imaginary components. Finite nonnegative AmpSF multiplies
   each vector; invalid factors make that vector unavailable.

The mapping calculation for either block is:

```text
array_start = header_block_absolute_offset + channel_array_relative_offset
array_bytes = product(array_shape) * dtype.itemsize
```

`_map_array()` rejects negative offsets/sizes, arrays exceeding their declared
block, and declared blocks extending past the physical file. Checking only the
array's shape would miss a bad block offset. `close()` releases both maps and the
file, including partially initialized instances.

## Coordinates and metadata

`image_axes()` deliberately returns Vector and Sample indices with origin zero
and unit step. Channel metadata such as `Fs`, `F0Ref`, or `BWInst` is useful
context, but the current adapter does not promote it to a physical sample axis
or synthesize image geometry.

`image_metadata()` extracts product/version, first-channel identity/count,
encoding, selected collection fields, and compatible channel parameter annotations.
It labels values as complex samples multiplied by AmpSF, without RCS calibration.
The raw path reads only the declared XML block and returns XML text; binary PVP,
transmit, support, and signal arrays are not dumped into that view.

## Tests and extension points

- [CRSD tests](../../tests/python/crsd-reader.test.py) exercise product headers,
  CF8/CI4/CI2 decoding, AmpSF, padded PVP records, invalid offsets and truncation.
- [Variation tests](../../tests/python/product-variations.test.py),
  [metadata tests](../../tests/python/raw-metadata.test.py), and
  [examples](../../examples/data/README.md).
- [SARkit CRSD API and standards references](https://sarkit.readthedocs.io/en/stable/reference/crsd.html).

Channel selection would require wiring `band` into channel descriptor/PVP/signal
selection and exposing source choices, not only adding a dropdown. Physical axes,
compressed signals, and transmit/support views likewise need explicit models and
tests. Do not reuse CPHD frequency semantics just because both formats contain
complex vector/sample arrays.
