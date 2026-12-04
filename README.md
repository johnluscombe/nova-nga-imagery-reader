<img src="public/icons/nova-nga.png" alt="Nova NGA icon" width="96" height="96" />

# NGA Imagery Reader

[![CI](https://github.com/johnluscombe/nova-nga-imagery-reader/actions/workflows/ci.yml/badge.svg)](https://github.com/johnluscombe/nova-nga-imagery-reader/actions/workflows/ci.yml)
[![Coverage](/../coverage/coverage.svg)](/../coverage/coverage-summary.json)

**Open NGA radar products. Explore the source data.**

Read **SICD, SIDD, CPHD, and CRSD** in [Nova](https://github.com/johnluscombe/nova),
with format-aware metadata, channel selection, and scientific analysis in the
same workspace. Image formation is provided separately by
[SAR Processing](https://github.com/johnluscombe/nova-sar-processing).

![Product opened in Nova with scientific image tools](docs/images/reader.png)

Synthetic SICD shown in Nova with axes, metadata, and percentile statistics.
The scene is illustrative, not an acquired radar image.

## What you can do

- Inspect raw metadata, source pixels, and selected bands/channels.
- Compare linked windows, plot slices, and summarize polygon regions with Nova's analysis tools.
- Adjust scaling and palettes, then export display images or numerical data.

| Product  | What you can explore                                                                                |
| -------- | --------------------------------------------------------------------------------------------------- |
| **SICD** | Complex SAR imagery, physical axes where available, and supported radiometric calibration metadata. |
| **SIDD** | Detected imagery with its product metadata and supported coordinates.                               |
| **CPHD** | Phase-history channels, FX/TOA axes, vector-axis choices, and common lossless signal codecs.        |
| **CRSD** | Received-signal channels and their supported timing and frequency context.                          |

## Add it to Nova

1. Obtain the built plugin directory (`dist/` when building from source).
2. In Nova, open **Home → Settings → Plugins → Open Plugins Folder**.
3. Copy the **entire directory** into its own subdirectory there, then restart Nova.
4. Use **Add Image** or drag a supported product into the workspace.

Nova manages the Python interpreter and this plugin's dependencies. The first
use may require network access to prepare them; users do not need to configure
a Python virtual environment. Advanced interpreter overrides are described in
the [development guide](docs/development.md).

If your Nova distribution already includes the NGA reader, no extra reader
installation is needed. Install only one copy of this plugin.

## Scope

This is a reader and analysis integration, not a claim of complete NGA
specification conformance. Codec, PVP, coordinate, and product-variant limits
are documented in the [CPHD support audit](docs/cphd-support-audit.md).
[Examples](examples/data/README.md) cover tested variations; synthetic fixtures
do not establish interoperability with every producer.

## Build and try locally

Use Node.js 24 or newer:

```sh
npm ci
npm run build
```

Then, from a matching Nova checkout:

```sh
NOVA_DEV_PLUGINS_DIRECTORY=../nova-nga-imagery-reader/dist npm run dev
```

Restart Nova after rebuilding a plugin. The vendored SDK archive allows a
standalone build without an adjacent SDK checkout.

## Learn more

- [Developer format guides: file structures and reader parsing](docs/formats/README.md)
- [Development, testing, coverage, and screenshot regeneration](docs/development.md)
- [Synthetic example products](examples/data/README.md)
- [Nova plugin documentation](https://github.com/johnluscombe/nova/blob/main/docs/image-plugins.md)

The coverage badge reports this repository's TypeScript and Python test coverage;
it does not measure format completeness or include Playwright GUI execution.
