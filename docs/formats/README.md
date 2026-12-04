# NGA Imagery Reader: developer format guide

Start here to trace a source file into Nova's scientific reader contract. Each
chapter explains the on-disk structure, field interpretation, exact code path,
validation, and the tests that exercise it.

- [SICD: complex images in NITF](sicd.md)
- [SIDD: detected products in NITF](sidd.md)
- [CPHD: phase-history channels and PVPs](cphd.md)
- [CRSD: received signals and binary blocks](crsd.md)

## Request path and ownership

```mermaid
flowchart LR
    File["Local product"] --> TS["src/index.ts"]
    TS --> Python["context.python.run"]
    Python --> Boot["backend/runtime.py"]
    Boot --> Worker["Nova scientific worker"]
    Worker --> Provider["backend/provider.py"]
    Provider --> Reader["Plugin reader / library decoder"]
    Reader --> Adapter["Source contract"]
    Adapter --> Result["Preview, metadata, axes, and numerical results"]
```

[`src/index.ts`](../../src/index.ts) implements the SDK boundary. It receives host
services in `initialize()`, passes the source path and operation flags to
[`backend/runtime.py`](../../backend/runtime.py), and parses worker JSON. The
host's Python service resolves the interpreter/dependency environment and runs a
child process without requiring a Python installation configured by the user.

The bootstrap puts the injected scientific toolkit on Python's import path and
binds the worker to this plugin's provider directory. The worker dispatches the
requested operation; [`backend/provider.py`](../../backend/provider.py) owns
recognition, opening, and raw-metadata extraction. Format-specific interpretation
belongs here, while Nova owns generic display scaling, preview sampling, pixels,
slices, polygon statistics, histograms, and exports.

The worker/provider protocol follows the matching Nova prerelease. The
[TypeScript SDK](https://github.com/johnluscombe/nova-plugin-sdk) supplies public
contracts, not a runtime decoder or an independently versioned Python toolkit.
See Nova's [source adapter](https://github.com/johnluscombe/nova/blob/main/src-electron/electron-assets/scientific/backend/source_adapter.py)
and [provider registry](https://github.com/johnluscombe/nova/blob/main/src-electron/electron-assets/scientific/backend/readers/registry.py)
for the host side of the boundary.

## Reading the source contract

- `get_data_size_as_tuple()` reports original `(rows, columns)`, not preview size.
- `read(rows, columns, index=0, squeeze=False)` receives zero-based Python slices.
  Normal source operations address the selected measurement as image zero.
- The public selection passed through `rasterBand` is **one-based**. The adapter
  maps it to a concrete source layer; it need not correspond to a physical TIFF
  band. Format chapters explain selection restrictions.
- `sample_kind` selects complex-I/Q or detected/scalar processing. A real power
  dataset must not be treated as an amplitude and squared again.
- `axes()`, `metadata()`, and `output_info()` describe coordinates, numerical
  meaning, and optional capabilities without putting format rules in Vue.
- Source arrays are read in windows or sampled grids. A small preview does not
  mean exact pixel inspection reads from the preview. Compression/chunk layouts
  can still require decoding more bytes than the requested window.
- Readers own open datasets and memory maps and must release them through
  `close()`, including failed initialization. Standard operations reopen sources
  in worker requests; do not rely on a persistent decoder object in the renderer.

Summary metadata is a curated set of readable fields. **Raw metadata** is a
separate extraction path and may describe headers and dataset layouts without
loading full numerical arrays. Neither is necessarily a complete metadata editor.

## Extending a reader

1. Add a small fixture with known samples, coordinates, units, and missing values.
2. Extend content recognition and the appropriate family parser; keep source
   paths and source selection explicit.
3. Validate dimensions, encodings, references, and numerical meaning before
   exposing a layer. Keep reads bounded and preserve source orientation.
4. Add source-value, metadata, coordinate, invalid-input, and cleanup tests.
   Assert numerical values, not just that a preview opens.
5. Add a GUI check when selection or capabilities change. Check that source
   choices survive workspace restoration and that graphs retain their selection.
6. Update this guide, the user-facing scope document, and example inventory.

The chapters describe the **current reader implementation**, not a claim that
all variants permitted by the external specification are supported. Synthetic
fixtures establish particular behaviors; real-producer validation is a separate
question. Build, Python environment, GUI host, and coverage commands are in the
[development guide](../development.md).
