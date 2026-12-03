import assert from "node:assert/strict";
import { test } from "node:test";
import plugin from "../../dist/index.js";

const families = ["sicd", "sidd", "cphd", "crsd"];
const productType = "cphd";
const source = "/products/scene with spaces";
const colors = { minimum: -2, maximum: 8, colors: ["#000000", "#ffffff"] };

/** Keep each worker request observable without replacing plugin behavior. */
function runtime() {
    const calls = [];
    const state = {
        response: { width: 4, height: 3, productType },
        stderr: [],
        error: null
    };
    plugin.initialize({
        directory: "/plugin",
        scientific: { backendDirectory: "/host/scientific/backend" },
        python: {
            async run(script, args, options) {
                calls.push({ script, args, options });
                for (const chunk of state.stderr) options.onStderr?.(chunk);
                if (state.error) throw state.error;
                return { stdout: JSON.stringify(state.response), stderr: "" };
            }
        }
    });
    return { calls, state, last: () => calls.at(-1) };
}

test("reader refuses operations without the host toolkit", async () => {
    plugin.initialize({
        python: {
            run() {
                throw new Error("must not run");
            }
        }
    });
    await assert.rejects(plugin.open(source), /toolkit service is unavailable/);
});

test("content probing accepts this family's products and rejects unrelated content", async () => {
    const r = runtime();
    for (const family of families) {
        r.state.response = family;
        assert.equal(await plugin.canOpen(source, {}), true);
        assert.deepEqual(r.last().args, [
            "/host/scientific/backend",
            source,
            "--identify"
        ]);
    }
    r.state.response = "unrelated";
    assert.equal(await plugin.canOpen(source, {}), false);
});

test("opening preserves source identity and uses the selected display options", async () => {
    const r = runtime();
    const opened = await plugin.open(source);
    assert.equal(opened.productType, productType);
    assert.equal(opened.supportsSourceColorScale, true);
    assert.deepEqual(r.last().args, ["/host/scientific/backend", source]);
    assert.equal(r.last().options.requirements, "requirements.txt");
    assert.equal(r.last().options.timeout, 120000);
    assert.equal(r.last().options.maxBuffer, 16 * 1024 * 1024);

    await plugin.open(source, {}, "real");
    assert.deepEqual(r.last().args.slice(2), ["--scaling", "real"]);
    await plugin.open(source, {}, undefined, colors);
    assert.deepEqual(r.last().args.slice(2), [
        "--display",
        "amplitude",
        JSON.stringify(colors)
    ]);
    await plugin.open(
        source,
        { managedDependencies: false, maxTiffPixels: 0, rasterBand: 2 },
        "power",
        colors
    );
    assert.deepEqual(r.last().args.slice(2), [
        "--display",
        "power",
        JSON.stringify(colors),
        "--max-tiff-pixels",
        "0",
        "--tiff-band",
        "2"
    ]);
    assert.equal(r.last().options.requirements, undefined);

    r.state.response = { width: 2, height: 2, productType: "other" };
    assert.equal((await plugin.open(source)).sourceSelectorLabel, undefined);
});

test("metadata, slices, pixels, and polygons forward the original source coordinates", async () => {
    const r = runtime();
    r.state.response = { format: "xml", content: "<metadata/>" };
    assert.deepEqual(await plugin.readMetadata(source, {}), r.state.response);
    assert.deepEqual(r.last().args.slice(2), ["--metadata"]);
    r.state.response = { points: [{ position: 2, value: -3 }] };
    assert.deepEqual(
        await plugin.readSlice(source, "horizontal", 3, {}),
        r.state.response
    );
    assert.deepEqual(r.last().args.slice(2), ["--slice", "horizontal", "3"]);
    await plugin.readSlice(source, "vertical", 2, {}, "imaginary");
    assert.deepEqual(r.last().args.slice(2), [
        "--slice",
        "vertical",
        "2",
        "imaginary"
    ]);
    await plugin.readPixel(source, 1, 2, {});
    assert.deepEqual(r.last().args.slice(2), [
        "--pixel",
        "1",
        "2",
        "amplitude",
        "0"
    ]);
    await plugin.readPixel(source, 1, 2, {}, "phase", 99);
    assert.deepEqual(r.last().args.slice(2), [
        "--pixel",
        "1",
        "2",
        "phase",
        "99"
    ]);
    const polygon = [
        { row: 0, column: 1 },
        { row: 2, column: 1 },
        { row: 2, column: 3 }
    ];
    await plugin.readRegion(source, polygon, {});
    assert.deepEqual(r.last().args.slice(2), [
        "--region",
        JSON.stringify(polygon),
        "amplitude",
        "0"
    ]);
    await plugin.readRegion(source, polygon, {}, "real", 12);
    assert.deepEqual(r.last().args.slice(2), [
        "--region",
        JSON.stringify(polygon),
        "real",
        "12"
    ]);
});

test("crop and image export use long operation timeouts and preserve settings", async () => {
    const r = runtime();
    r.state.response = { path: "/output/chip.tif" };
    const selection = { row: 1, column: 2, width: 4, height: 3 };
    assert.equal(
        await plugin.crop(source, "/output", selection, {}),
        "/output/chip.tif"
    );
    assert.deepEqual(r.last().args.slice(2), [
        "--crop",
        "/output",
        JSON.stringify(selection)
    ]);
    assert.equal(r.last().options.timeout, 600000);
    await plugin.exportImage(source, "/output/image.png", {});
    assert.deepEqual(r.last().args.slice(2), [
        "--export",
        "/output/image.png",
        "amplitude",
        "null"
    ]);
    await plugin.exportImage(source, "/output/image.png", {}, "real", colors);
    assert.deepEqual(r.last().args.slice(2), [
        "--export",
        "/output/image.png",
        "real",
        JSON.stringify(colors)
    ]);
    assert.equal(r.last().options.timeout, 600000);
});

test("progress accepts fragmented protocol lines and ignores unrelated diagnostics", async () => {
    const r = runtime();
    r.state.stderr = [
        "NOVA_LOAD_PROG",
        "RESS:7\nwarning text\nNOVA_EXPORT_PROGRESS:42\n",
        "NOVA_LOAD_PROGRESS:101\nNOVA_LOAD_PROGRESS:-1\n",
        "x".repeat(70000),
        "\nNOVA_LOAD_PROGRESS:100\n"
    ];
    const progress = [];
    await plugin.open(source, {}, undefined, undefined, value =>
        progress.push(value)
    );
    assert.deepEqual(progress, [7, 42, 100]);
    // Operations without a callback may still receive protocol output.
    await plugin.readMetadata(source, {});
});

test("numerical export forwards cancellation and strips callbacks from serialized settings", async () => {
    const r = runtime();
    const controller = new AbortController();
    const progress = [];
    r.state.stderr = ["NOVA_EXPORT_PROGRESS:80\n"];
    const settings = { scaling: "real", format: "npz", compressed: false };
    await plugin.exportNumerical(
        source,
        "/output/data.npz",
        {
            ...settings,
            signal: controller.signal,
            onProgress: value => progress.push(value)
        },
        {}
    );
    assert.deepEqual(r.last().args.slice(2), [
        "--export-numerical",
        "/output/data.npz",
        JSON.stringify(settings)
    ]);
    assert.equal(r.last().options.signal, controller.signal);
    assert.equal(r.last().options.timeout, 600000);
    assert.deepEqual(progress, [80]);
    const failure = Object.assign(new Error("cancelled"), {
        name: "AbortError"
    });
    r.state.error = failure;
    await assert.rejects(
        plugin.exportNumerical(
            source,
            "/output/data.npz",
            { ...settings, signal: controller.signal },
            {}
        ),
        error => error === failure
    );
});
