import { test } from "node:test";
import assert from "node:assert/strict";
import plugin from "../../dist/index.js";

test("NGA reader uses injected runtime services and preserves native operations", async () => {
    const requests = [];
    plugin.initialize({
        directory: "/plugins/nga",
        scientific: { backendDirectory: "/nova/scientific/backend" },
        python: {
            async run(script, args, options) {
                requests.push({ script, args, options });
                return {
                    stdout: args.includes("--identify")
                        ? '"cphd"'
                        : args.includes("--crop")
                          ? '{"path":"/crop/result.sicd"}'
                          : '{"width":2,"height":2,"productType":"cphd"}',
                    stderr: ""
                };
            }
        }
    });
    assert.equal(await plugin.canOpen("/source.cphd", {}), true);
    assert.equal(
        (await plugin.open("/source.cphd", {})).sourceSelectorLabel,
        "CPHD channel"
    );
    assert.equal(
        await plugin.crop("/source.sicd", "/crop", {}, {}),
        "/crop/result.sicd"
    );
    assert.ok(
        requests.every(
            request =>
                request.script === "backend/runtime.py" &&
                request.args[0] === "/nova/scientific/backend"
        )
    );
    assert.ok(
        requests.every(
            request => request.options.requirements === "requirements.txt"
        )
    );
    await plugin.readPixel("/source.cphd", 1, 2, {
        managedDependencies: false,
        rasterBand: 2
    });
    assert.equal(requests.at(-1).options.requirements, undefined);
    assert.deepEqual(requests.at(-1).args.slice(-2), ["--tiff-band", "2"]);
});
