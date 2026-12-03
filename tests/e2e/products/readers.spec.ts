import {
    clickRibbon,
    selectRibbonFor,
    createWorkspace,
    chooseFile
} from "../support/helpers";
import { test, expect, python } from "../support/fixtures";
import { existsSync, readdirSync, copyFileSync, readFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";

const execute = promisify(execFile);

test("SIDD products open through Scientific Imagery with source inspection and slicing", async ({
    application,
    profile
}) => {
    // Source operations spawn Python workers; coverage runners can take over five seconds.
    test.setTimeout(90_000);

    const expectScientific = expect.configure({ timeout: 30_000 });

    try {
        await execute(python, ["-c", "import sarpy, numpy"]);
    } catch {
        test.skip(
            true,
            "SIDD integration requires Python with the Scientific Imagery requirements installed."
        );
    }

    const file = path.join(profile, "derived.sidd");

    await execute(python, [
        "-c",
        `import importlib.util, pathlib, sys, numpy as np
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('fixtures', sys.argv[1])
fixtures = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixtures)
fixtures.SiddReaderTests().fixture(pathlib.Path(sys.argv[2]), np.arange(32, dtype='uint16').reshape(4,8) * 1000, 'MONO16I')`,
        path.resolve("tests/python/sidd-reader.test.py"),
        file
    ]);

    const page = await application.firstWindow();
    const workspace = await createWorkspace(application, page, profile);

    await chooseFile(application, file);
    await clickRibbon(page, "Add Image");

    const source = page.getByRole("article", {
        name: "derived.sidd",
        exact: true
    });

    await expectScientific(
        source.getByRole("img", { name: "derived.sidd", exact: true })
    ).toBeVisible();
    await clickRibbon(page, "Color Scale");

    const colorDialog = page.getByRole("dialog");

    await colorDialog.getByLabel("Minimum", { exact: true }).fill("0");
    await colorDialog.getByLabel("Maximum", { exact: true }).fill("31000");
    await colorDialog
        .getByLabel("Choose minimum color", { exact: true })
        .fill("#0000ff");
    await colorDialog
        .getByLabel("Choose maximum color", { exact: true })
        .fill("#ff0000");
    await colorDialog
        .getByRole("button", { name: "Apply", exact: true })
        .click();
    await expectScientific(source.getByRole("img")).toBeVisible();

    const exported = path.join(profile, "derived-export.png");
    const nitf = path.join(profile, "derived-export.nitf");

    for (const output of [exported, nitf]) {
        await application.evaluate(({ dialog }, filePath) => {
            dialog.showSaveDialog = async () => ({ canceled: false, filePath });
        }, output);
        await clickRibbon(page, "Save");
        await expectScientific.poll(() => existsSync(output)).toBe(true);
    }

    const pngSize = await application.evaluate(
        ({ nativeImage }, filePath) =>
            nativeImage.createFromPath(filePath).getSize(),
        exported
    );

    expectScientific(pngSize).toEqual({ width: 8, height: 4 });
    expectScientific(
        await application.evaluate(
            ({ nativeImage }, filePath) => [
                ...nativeImage
                    .createFromPath(filePath)
                    .toBitmap()
                    .subarray(0, 4)
            ],
            exported
        )
    ).toEqual([255, 0, 0, 255]);

    expectScientific(readFileSync(nitf)).toEqual(readFileSync(file));

    await selectRibbonFor(page, "Scaling");
    await expectScientific(
        page.getByRole("button", { name: "Scaling", exact: true })
    ).toBeDisabled();
    await clickRibbon(page, "Metadata");
    await expectScientific(
        source.getByRole("complementary", { name: "Image metadata" })
    ).toContainText("SIDD / NITF");
    await expectScientific(source).toContainText("MONO16I");
    await clickRibbon(page, "Pixel Values");

    const bounds = (await source.locator(".slice-viewport").boundingBox())!;
    const scale = Math.min(bounds.width / 8, bounds.height / 4);

    await page.mouse.move(
        bounds.x + (bounds.width - 8 * scale) / 2 + 3.5 * scale,
        bounds.y + (bounds.height - 4 * scale) / 2 + 2.5 * scale
    );
    await expectScientific(source.getByRole("status")).toContainText(
        "Row 2 · Column 3"
    );
    await expectScientific(source.getByRole("status")).toContainText(
        "Derived image intensity: 19000"
    );
    await clickRibbon(page, "Slice");

    const strip = source.getByRole("button", {
        name: "Horizontal slice selector for derived.sidd",
        exact: true
    });

    await strip.focus();
    await strip.press("Enter");

    const graph = page.getByRole("article", {
        name: "Horizontal slice: derived.sidd · row 2",
        exact: true
    });

    await expectScientific(
        graph.getByRole("img", {
            name: "Derived image intensity by Column (pixel)",
            exact: true
        })
    ).toBeVisible();
    // Reopen from disk to verify persistence beyond the current widget state.
    await clickRibbon(page, "Close");
    await chooseFile(application, workspace);
    await clickRibbon(page, "Open");
    await expectScientific(
        source.getByRole("img", { name: "derived.sidd", exact: true })
    ).toBeVisible();
    await expectScientific(page.getByRole("article")).toHaveCount(1);
});

test("scientific polygon statistics use source values, follow scaling and restore", async ({
    application,
    profile
}) => {
    // Source operations spawn Python workers; coverage runners can take over five seconds.
    test.setTimeout(90_000);

    const expectScientific = expect.configure({ timeout: 30_000 });

    try {
        await execute(python, ["-c", "import sarpy, numpy"]);
    } catch {
        test.skip(
            true,
            "Scientific region integration requires the Python image dependencies."
        );
    }

    const file = path.join(profile, "region.nitf");

    await execute(python, [
        "-c",
        `import importlib.util, pathlib, sys, numpy as np
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('fixtures', sys.argv[1])
fixtures = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixtures)
data = np.full((8,8),100+0j,dtype='complex64')
data[:3,:3] = 3+4j
fixtures.SicdPreviewTests().fixture(pathlib.Path(sys.argv[2]),data)`,
        path.resolve("tests/python/sicd-reader.test.py"),
        file
    ]);

    const page = await application.firstWindow();
    const workspace = await createWorkspace(application, page, profile);

    await chooseFile(application, file);
    await clickRibbon(page, "Add Image");

    const source = page.getByRole("article", {
        name: "region.nitf",
        exact: true
    });

    await expectScientific(
        source.getByRole("img", { name: "region.nitf", exact: true })
    ).toBeVisible();
    await clickRibbon(page, "Polygon");

    const viewport = (await source.locator(".slice-viewport").boundingBox())!;
    const scale = Math.min(viewport.width / 8, viewport.height / 8);
    const left = viewport.x + (viewport.width - 8 * scale) / 2,
        top = viewport.y + (viewport.height - 8 * scale) / 2;

    for (const [column, row] of [
        [0.1, 0.1],
        [2.9, 0.1],
        [2.9, 2.9],
        [0.1, 2.9],
        [0.1, 0.1]
    ]) {
        await page.mouse.click(left + column! * scale, top + row! * scale);
    }

    const pane = source.getByRole("region", {
        name: "Image statistics",
        exact: true
    });

    await expectScientific(
        pane.getByText("Polygon 1", { exact: true })
    ).toBeVisible();
    await expectScientific(pane).toContainText("9 finite samples");

    const median = pane
        .getByText("50th percentile", { exact: true })
        .locator("..")
        .locator("dd");

    await expectScientific(median).toHaveText("5");
    await clickRibbon(page, "Scaling");
    await page
        .getByRole("menuitemradio", { name: "Real", exact: true })
        .click();
    await expectScientific(median).toHaveText("3");
    // Reopen from disk to verify persistence beyond the current widget state.
    await clickRibbon(page, "Close");
    await chooseFile(application, workspace);
    await clickRibbon(page, "Open");
    await expectScientific(median).toHaveText("3");
    await expectScientific(
        pane.getByText("Polygon 1", { exact: true })
    ).toBeVisible();
    await expectScientific(source.locator(".closed-polygon")).toBeVisible();
    await clickRibbon(page, "Clear Region");
    await expectScientific(median).toHaveText("100");
    await expectScientific(source.locator(".closed-polygon")).toHaveCount(0);
});

test("cropping a SICD preserves a scientific source product and restores it", async ({
    application,
    profile
}) => {
    test.setTimeout(120_000);

    try {
        await execute(python, ["-c", "import sarpy, numpy"]);
    } catch {
        test.skip(
            true,
            "SICD cropping requires Scientific Imagery Python dependencies."
        );
    }

    copyFileSync(
        path.resolve("examples/data/sicd/point-target.sicd"),
        path.join(profile, "source.sicd")
    );

    const page = await application.firstWindow();
    const workspace = await createWorkspace(application, page, profile);

    await chooseFile(application, path.join(profile, "source.sicd"));
    await clickRibbon(page, "Add Image");

    const source = page.getByRole("article", {
        name: "source.sicd",
        exact: true
    });

    await expect(source.getByRole("img")).toBeVisible();

    await clickRibbon(page, "Crop");

    const bounds = (await source.locator(".slice-viewport").boundingBox())!;
    const scale = Math.min(bounds.width / 128, bounds.height / 128);
    const left = bounds.x + (bounds.width - 128 * scale) / 2;
    const top = bounds.y + (bounds.height - 128 * scale) / 2;

    await page.mouse.move(left + 16.1 * scale, top + 16.1 * scale);
    await page.mouse.down();
    await page.mouse.move(left + 47.9 * scale, top + 47.9 * scale);
    await page.mouse.up();
    await source
        .getByRole("button", { name: "Create Crop", exact: true })
        .click();

    const cropped = page.getByRole("article", {
        name: "source-crop.sicd",
        exact: true
    });

    // Cropping and reopening the scientific product each start Python workers.
    await expect(cropped.getByRole("img")).toBeVisible({ timeout: 60_000 });
    await expect(cropped).toContainText("32 × 32");

    await clickRibbon(page, "Metadata");

    await expect(cropped).toContainText("SICD / NITF");

    await selectRibbonFor(page, "Metadata");

    await expect(
        page.getByRole("button", { name: "Create SIDD", exact: true })
    ).toHaveCount(0);

    // Reopen from disk to verify persistence beyond the current widget state.
    await clickRibbon(page, "Close");
    await chooseFile(application, workspace);
    await clickRibbon(page, "Open");

    await expect(cropped.getByRole("img")).toBeVisible({ timeout: 60_000 });
    await expect(source.getByRole("img")).toBeVisible();
});

test("CRSD receive data supports complex inspection and restores without offering image formation", async ({
    application,
    profile
}) => {
    try {
        await execute(python, ["-c", "import sarkit.crsd, numpy"]);
    } catch {
        test.skip(
            true,
            "CRSD requires SARkit in the configured Python environment."
        );
    }

    const file = path.join(profile, "signal.crsd");

    await execute(python, [
        "-B",
        "-c",
        `import runpy, pathlib, sys, numpy as np
module = runpy.run_path(sys.argv[1], run_name='fixture')
module['CrsdReaderTests'].fixture(pathlib.Path(sys.argv[2]), (np.arange(32).reshape(4,8) + 2j).astype(np.complex64), factors=[1,2,3,4])`,
        path.resolve("tests/python/crsd-reader.test.py"),
        file
    ]);

    const page = await application.firstWindow();
    const workspace = await createWorkspace(application, page, profile);

    await chooseFile(application, file);
    await clickRibbon(page, "Add Image");

    const source = page.getByRole("article", {
        name: "signal.crsd",
        exact: true
    });

    await expect(source.getByRole("img")).toBeVisible();

    await clickRibbon(page, "Metadata");

    await expect(
        source.getByRole("complementary", { name: "Image metadata" })
    ).toContainText("CRSDsar");
    await expect(source).toContainText("not a formed image");
    await expect(
        page.getByRole("tab", { name: "Image", exact: true })
    ).toBeVisible();

    for (const name of ["Crop", "Form SICD", "Create SIDD"]) {
        if (name !== "Crop") {
            await selectRibbonFor(page, "Metadata");

            await expect(
                page.getByRole("button", { name: name, exact: true })
            ).toHaveCount(0);

            continue;
        }

        await expect(
            page.getByRole("button", { name, exact: true })
        ).toBeDisabled();
    }

    await clickRibbon(page, "Scaling");

    await expect(
        page.getByRole("menuitemradio", { name: "RCS (m²)", exact: true })
    ).toHaveAttribute("aria-disabled", "true");

    await page
        .getByRole("menuitemradio", { name: "Real", exact: true })
        .click();

    await expect(source.getByRole("img")).toBeVisible();

    // Close metadata so the image has enough room for stable fitted-coordinate inspection.
    await source
        .getByRole("button", { name: "Close metadata", exact: true })
        .click();
    await clickRibbon(page, "Pixel Values");

    const bounds = (await source.locator(".slice-viewport").boundingBox())!;
    const scale = Math.min(bounds.width / 8, bounds.height / 4);

    await page.mouse.move(
        bounds.x + (bounds.width - 8 * scale) / 2 + 3.5 * scale,
        bounds.y + (bounds.height - 4 * scale) / 2 + 2.5 * scale
    );

    await expect(source.getByRole("status")).toContainText(
        "Real component: 57"
    );

    await clickRibbon(page, "Slice");

    const strip = source.getByRole("button", {
        name: "Horizontal slice selector for signal.crsd",
        exact: true
    });

    await strip.focus();
    await strip.press("Enter");

    await expect(page.getByRole("article")).toHaveCount(2);

    // Reopen from disk to verify persistence beyond the current widget state.
    await clickRibbon(page, "Close");
    await chooseFile(application, workspace);
    await clickRibbon(page, "Open");

    await expect(source.getByRole("img")).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(1);

    await clickRibbon(page, "Scaling");

    await expect(
        page.getByRole("menuitemradio", { name: "Real", exact: true })
    ).toHaveAttribute("aria-checked", "true");

    await page.keyboard.press("Escape");
});
