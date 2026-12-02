# NGA Imagery Reader

An independently installed Nova reader plugin for SICD, SIDD, CPHD, and CRSD.
The plugin ID is `nova.nga-imagery-reader`; each opened product advertises its
`productType` so other plugins can distinguish the four families.

The plugin owns format detection, decoding, metadata interpretation, coordinate
axes, channel selection, calibration interpretation, and native crop adapters.
It uses Nova's injected scientific toolkit for common previews, statistics,
histograms, pixel inspection, slices, regions, and exports. Product formation
belongs to the separate SAR Processing plugin.

## Build and install

Use Node 24 or newer and the adjacent `nova-plugin-sdk` checkout. The SDK archive
is pinned to 0.1.0 until the first release; Nova's `npm run sdk:refresh` updates
all sibling consumers.

```sh
npm ci
npm test
```

Copy the entire `dist` directory into a `nga-imagery-reader` directory inside
Nova's user plugin directory, then restart Nova. Nova's plugin documentation
lists the platform-specific user plugin directory. For development, set
`NOVA_DEV_PLUGINS_DIRECTORY` to the absolute path to `dist` when launching Nova.
Use a Nova build containing the injected `scientific.backendDirectory` service.

The default `parameters.python: "auto"` uses Nova's Python service, which installs
this plugin's `requirements.txt` into its managed environment. To use an existing
virtual environment, set `parameters.python` in the installed `plugin.json` to
its Python executable. Set `managedDependencies` to `false` only when you manage
that interpreter's dependencies yourself:

```sh
/path/to/venv/bin/python -m pip install -r requirements.txt
```

Install this reader before using SAR Processing's Form SICD or Create SIDD.
Nova itself continues to bundle Capella, NISAR, UAVSAR, Raster, SVG, and Video.
Old unreleased scenarios referring to individual `nova.sicd`, `nova.sidd`,
`nova.cphd`, or `nova.crsd` plugins should have their images added again.

## Tests and examples

```sh
npm test
NOVA_SCIENTIFIC_TOOLKIT=/path/to/nova/src-electron/electron-assets/scientific/backend \
  /path/to/venv/bin/python scripts/test-python.py
```

Python suites exercise the extracted readers against Nova's generic toolkit.
[Examples](examples/data/README.md) include version, channel, compression,
domain, and collection variations. The [CPHD support audit](docs/cphd-support-audit.md)
describes tested coverage and remaining limitations; fixtures do not establish
complete specification compliance or real-producer interoperability.

This repository has no publishing configuration or remote configured yet.

## GUI tests

Product-specific Playwright tests live in `tests/e2e`. Download the Nova GUI
host with `npm run test:host`, then run `npm run test:e2e`. Set
`NOVA_TEST_PYTHON` to an interpreter with this plugin's requirements installed.
The download uses authenticated `gh` access to `johnluscombe/nova` Actions
artifacts; CI uses `NOVA_GUI_TOKEN` when cross-repository access is private.
Pin a build with `NOVA_GUI_RUN_ID`.

For local development, run `npm run test:host:pack` in Nova, then
`NOVA_TEST_HOST=../nova npm run test:host` here. See Nova's
[plugin testing guide](https://github.com/johnluscombe/nova/blob/main/docs/plugin-testing.md)
for setup, dependencies, and host version details.
