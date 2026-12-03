import { execFileSync } from "node:child_process";
import path from "node:path";
import { test, expect, python } from "../../.nova-host/testing/fixtures";
import { chooseFile, clickRibbon } from "../../.nova-host/testing/helpers";
import { capture } from "./support";

test("capture README with a synthetic product", async ({
    application,
    profile
}) => {
    execFileSync(python, ["scripts/readme/generate-data.py", profile], {
        stdio: "inherit"
    });
    await application.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]!.setSize(1440, 960);
    });
    const page = await application.firstWindow();
    await page.evaluate(() =>
        localStorage.setItem("nova.settings.theme", "dark")
    );
    await page.reload();
    await chooseFile(application, path.join(profile, "Synthetic SICD.sicd"));
    await clickRibbon(page, "Add Image");
    const widget = page.getByRole("article").first();
    await expect(widget.getByRole("img").first()).toBeVisible({
        timeout: 60_000
    });
    await widget.getByRole("button", { name: /^Maximize / }).click();
    await clickRibbon(page, "Axes");
    await clickRibbon(page, "Color Scale");
    const dialog = page.getByRole("dialog");
    await dialog
        .getByRole("combobox", { name: "Palette", exact: true })
        .click();
    await page.getByRole("option", { name: "Viridis", exact: true }).click();
    await dialog.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await clickRibbon(page, "Metadata");
    await clickRibbon(page, "Statistics");
    await expect(
        widget.getByRole("region", { name: "Image statistics" })
    ).toBeVisible();
    await page.getByRole("tab", { name: "Image", exact: true }).click();
    await capture(page, "reader.png");
});
