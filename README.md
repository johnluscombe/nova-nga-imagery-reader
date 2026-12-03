<img src="public/icons/nova-nga.png" alt="Nova NGA icon" width="96" height="96" />

# NGA Imagery Reader

[![CI](https://github.com/johnluscombe/nova-nga-imagery-reader/actions/workflows/ci.yml/badge.svg)](https://github.com/johnluscombe/nova-nga-imagery-reader/actions/workflows/ci.yml)
[![Coverage](/../coverage/coverage.svg)](/../coverage/coverage-summary.json)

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
Old unreleased workspaces referring to individual `nova.sicd`, `nova.sidd`,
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

## Coverage

Run `npm run test:coverage` for HTML, JSON, and LCOV reports under `coverage/`.
Open `coverage/index.html` for the report links and repository line percentage.
CI uploads a `repository-coverage` artifact and publishes the README badge from
successful `main` builds. Pull requests report coverage without publishing badges.
The first successful CI run creates the `coverage` branch. The badge is a repository-hosted SVG with a relative branch link, so it works
with private repositories and forks without a public badge service.

Install `requirements-dev.txt` into the same Python interpreter used by the
tests, then set `NOVA_TEST_PYTHON` to that interpreter when needed. The command
runs the existing Node tests and Python integration suites, collecting Python
subprocesses through an opt-in startup hook. It does not modify your interpreter
or the normal test commands. Plugin requirements must also be installed.

The badge combines covered/total TypeScript and Python lines, not an average of
percentages. TypeScript uses c8/Istanbul with compiler source maps; Python uses
coverage.py with source and packaged backend paths merged. Untested source files
are included. Dependencies, the Nova toolkit, tests, and generated copies are
excluded. `coverage/repository-summary.json` records each language's counts.

For readers, download the GUI toolkit with `npm run test:host` first or set
`NOVA_SCIENTIFIC_TOOLKIT` to a local Nova scientific/backend directory. Playwright
still runs separately; its GUI execution is not included in this coverage number.
