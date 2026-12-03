import type { Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

/** Capture rendered UI without replacing images or changing application styles. */
export async function capture(page: Page, filename: string) {
    await mkdir("docs/images", { recursive: true });
    await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(
            [...document.images]
                .filter(image => image.offsetParent !== null)
                .map(image => image.decode().catch(() => {}))
        );
    });
    await page.mouse.move(1438, 1);
    await page.screenshot({
        path: path.resolve("docs/images", filename),
        animations: "disabled",
        scale: "css"
    });
}
