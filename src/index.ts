import type {
    ImagePlugin,
    ImagePluginContext,
    PluginParameters,
    Scaling,
    ColorScale,
    ImagePluginResult,
    SliceData,
    PixelData,
    RegionStatistics
} from "@nova/plugin-sdk";
import { parseMetadataAxes as sicdAxes } from "./metadata/sicd.js";
import { parseMetadataAxes as siddAxes } from "./metadata/sidd.js";

let context: ImagePluginContext;

/**
 * Execute the installed plugin's worker through injected Python services.
 *
 * @param file - Source product path.
 * @param args - Format-neutral worker command arguments.
 * @param parameters - Interpreter and dependency configuration.
 * @param progress - Optional completed-work callback.
 * @param signal - Optional operation cancellation signal.
 * @returns Parsed JSON response from the scientific worker.
 */
async function run<T>(
    file: string,
    args: string[],
    parameters: PluginParameters = {},
    progress?: (percent: number) => void,
    signal?: AbortSignal
): Promise<T> {
    const toolkit = context?.scientific?.backendDirectory;
    if (!toolkit)
        throw new Error(
            "Update Nova: its scientific Python toolkit service is unavailable."
        );
    let pending = "";
    const result = await context.python.run(
        "backend/runtime.py",
        [
            toolkit,
            file,
            ...args,
            ...(parameters.maxTiffPixels === undefined
                ? []
                : ["--max-tiff-pixels", String(parameters.maxTiffPixels)]),
            ...(parameters.rasterBand === undefined
                ? []
                : ["--tiff-band", String(parameters.rasterBand)])
        ],
        {
            ...(parameters.managedDependencies === false
                ? {}
                : { requirements: "requirements.txt" }),
            environmentVersion: "nga-reader-1",
            timeout:
                args.includes("--export-numerical") ||
                args.includes("--export") ||
                args.includes("--crop")
                    ? 600_000
                    : 120_000,
            maxBuffer: 16 * 1024 * 1024,
            ...(signal ? { signal } : {}),
            onStderr(chunk) {
                pending += chunk;
                const lines = pending.split("\n");
                pending = lines.pop()!.slice(-65536);
                for (const line of lines) {
                    const match = /^NOVA_(?:LOAD|EXPORT)_PROGRESS:(\d+)$/.exec(
                        line
                    );
                    if (match && Number(match[1]) <= 100)
                        progress?.(Number(match[1]));
                }
            }
        }
    );
    return JSON.parse(result.stdout) as T;
}

export default {
    initialize(value) {
        context = value;
    },
    interpretMetadataAxes: (value, image) =>
        sicdAxes(value, image) ?? siddAxes(value, image),
    async canOpen(file, parameters) {
        return ["sicd", "sidd", "cphd", "crsd"].includes(
            await run<string>(file, ["--identify"], parameters)
        );
    },
    async open(
        file,
        parameters,
        scaling?: Scaling,
        colors?: ColorScale,
        progress?
    ) {
        const args = colors
            ? ["--display", scaling ?? "amplitude", JSON.stringify(colors)]
            : scaling
              ? ["--scaling", scaling]
              : [];
        const result = await run<ImagePluginResult>(
            file,
            args,
            parameters,
            progress
        );
        return {
            ...result,
            supportsSourceColorScale: true,
            ...(result.productType === "cphd"
                ? { sourceSelectorLabel: "CPHD channel" }
                : {})
        };
    },
    readMetadata: (file, parameters) =>
        run<{ format: "xml" | "json" | "text"; content: string }>(
            file,
            ["--metadata"],
            parameters
        ),
    readSlice: (file, orientation, index, parameters, scaling) =>
        run<SliceData>(
            file,
            [
                "--slice",
                orientation,
                String(index),
                ...(scaling ? [scaling] : [])
            ],
            parameters
        ),
    readPixel: (
        file,
        row,
        column,
        parameters,
        scaling = "amplitude",
        peak = 0
    ) =>
        run<PixelData>(
            file,
            ["--pixel", String(row), String(column), scaling, String(peak)],
            parameters
        ),
    readRegion: (file, polygon, parameters, scaling = "amplitude", peak = 0) =>
        run<RegionStatistics>(
            file,
            ["--region", JSON.stringify(polygon), scaling, String(peak)],
            parameters
        ),
    async crop(file, directory, selection, parameters) {
        return (
            await run<{ path: string }>(
                file,
                ["--crop", directory, JSON.stringify(selection)],
                parameters
            )
        ).path;
    },
    async exportImage(
        file,
        output,
        parameters,
        scaling = "amplitude",
        colors?
    ) {
        await run(
            file,
            ["--export", output, scaling, JSON.stringify(colors ?? null)],
            parameters
        );
    },
    async exportNumerical(file, output, options, parameters) {
        const { signal, onProgress, ...settings } = options;
        await run(
            file,
            ["--export-numerical", output, JSON.stringify(settings)],
            parameters,
            onProgress,
            signal
        );
    }
} satisfies ImagePlugin;
