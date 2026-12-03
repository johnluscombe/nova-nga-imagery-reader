import assert from "node:assert/strict";
import { test } from "node:test";
import plugin from "../../dist/index.js";
import {
    dimensions,
    number,
    object,
    spacing
} from "../../dist/metadata/helpers.js";

const image = { name: "scene", width: 4, height: 3, metadata: {} };
const parse = (value, context = image) =>
    plugin.interpretMetadataAxes(value, context);
const explicit = () => ({
    width: 4,
    height: 3,
    axes: {
        row: { label: "Range", unit: "m", origin: -3, spacing: 2 },
        column: { label: "Azimuth", unit: "pixel", origin: 1, spacing: 1 }
    }
});
const sicd = (type = "XRGYCR") => ({
    SICD: {
        Grid: { Type: type, Row: { SS: 2 }, Col: { SS: 3 } },
        ImageData: {
            NumCols: 4,
            NumRows: 3,
            FirstRow: 2,
            FirstCol: 5,
            SCPPixel: { Row: 4, Col: 7 }
        }
    }
});
const sidd = () => ({
    SIDD: {
        Measurement: {
            PixelFootprint: { Col: 4, Row: 3 },
            PlaneProjection: {
                SampleSpacing: { Row: 2, Col: 3 },
                ReferencePoint: { Point: { Row: 4, Col: 7 } }
            }
        }
    }
});

test("metadata helpers distinguish records, finite numbers, spacings and source grids", () => {
    for (const value of [null, undefined, 0, [], "text"])
        assert.deepEqual(object(value), {});
    const record = { field: 3 };
    assert.equal(object(record), record);
    assert.equal(number(-3, "Origin"), -3);
    for (const value of [NaN, Infinity, "3", null])
        assert.throws(
            () => number(value, "Origin"),
            /Origin must be a finite number/
        );
    for (const value of [0, -1, Infinity, undefined])
        assert.throws(() => spacing(value));
    assert.equal(spacing(0.25), 0.25);
    dimensions(4, 3, image);
    assert.throws(() => dimensions(4.5, 3, image), /integer/);
    assert.throws(
        () => dimensions(4, Number.MAX_SAFE_INTEGER + 1, image),
        /integer/
    );
    assert.throws(() => dimensions(5, 3, image), /do not match/);
});

test("SICD grid labels and chipped origins follow the scene-center reference", () => {
    for (const [type, labels] of Object.entries({
        XRGYCR: ["Down-range", "Cross-range"],
        RGAZIM: ["Down-range", "Cross-range (azimuth)"],
        RGZERO: ["Down-range", "Cross-range (azimuth)"],
        XCTYAT: ["Cross-track", "Along-track"],
        PLANE: ["Row distance", "Column distance"]
    })) {
        const result = parse(sicd(type), {
            ...image,
            metadata: { Format: "SICD / NITF" }
        });
        assert.deepEqual(result, {
            schema: "SICD",
            automatic: true,
            axes: {
                row: { label: labels[0], unit: "m", spacing: 2, origin: -4 },
                column: { label: labels[1], unit: "m", spacing: 3, origin: -6 }
            }
        });
    }
    assert.equal(parse(sicd()).automatic, false);
    assert.equal(parse(sicd().SICD).schema, "SICD");
});

test("SIDD plane coordinates honor reference-point offsets and override policy", () => {
    const result = parse(sidd(), { ...image, metadata: { Format: "SIDD 3" } });
    assert.deepEqual(result, {
        schema: "SIDD plane projection",
        automatic: true,
        axes: {
            row: { label: "Row distance", unit: "m", spacing: 2, origin: -8 },
            column: {
                label: "Column distance",
                unit: "m",
                spacing: 3,
                origin: -21
            }
        }
    });
    assert.equal(parse(sidd()).automatic, false);
    assert.equal(parse(sidd().SIDD).schema, "SIDD plane projection");
});

test("explicit axes accept matching legacy and nested dimensions and return detached records", () => {
    for (const family of ["SICD", "SIDD"]) {
        const source = explicit();
        const result = parse({ [family]: source });
        assert.equal(result.schema, "Image axes");
        assert.equal(result.automatic, true);
        assert.deepEqual(result.axes, source.axes);
        result.axes.row.origin = 100;
        assert.equal(source.axes.row.origin, -3);
        const nested = explicit();
        nested.image = {
            name: "scene",
            width: nested.width,
            height: nested.height
        };
        delete nested.width;
        delete nested.height;
        assert.equal(parse({ [family]: nested }).axes.column.origin, 1);
    }
});

test("unrelated and incomplete metadata does not claim axes", () => {
    for (const value of [
        undefined,
        null,
        [],
        {},
        { hello: 1 },
        { SICD: {} },
        { SIDD: {} }
    ])
        assert.equal(parse(value), undefined);
});

test("invalid explicit units, dimensions, and product names are rejected", () => {
    for (const family of ["SICD", "SIDD"]) {
        const named = explicit();
        named.image = { name: "other" };
        assert.throws(() => parse({ [family]: named }), /different image/);
        const units = explicit();
        units.axes.column.unit = "degree";
        assert.throws(() => parse({ [family]: units }), /explicit meter/);
        const size = explicit();
        size.width = 5;
        assert.throws(() => parse({ [family]: size }), /do not match/);
        for (const direction of ["row", "column"]) {
            const overflow = explicit();
            overflow.axes[direction].origin = Number.MAX_VALUE;
            overflow.axes[direction].spacing = Number.MAX_VALUE;
            assert.throws(() => parse({ [family]: overflow }), /numeric range/);
        }
    }
});

test("SICD rejects unsupported grids, invalid chip offsets and bad physical references", () => {
    assert.throws(() => parse(sicd("UNKNOWN")), /Unsupported SICD grid/);
    for (const offset of [-1, 0.5]) {
        const value = sicd();
        value.SICD.ImageData.FirstRow = offset;
        assert.throws(() => parse(value), /nonnegative integers/);
    }
    const center = sicd();
    center.SICD.ImageData.SCPPixel.Col = NaN;
    assert.throws(() => parse(center), /Scene-center pixel/);
    const step = sicd();
    step.SICD.Grid.Row.SS = 0;
    assert.throws(() => parse(step), /positive/);
    const plane = sidd();
    delete plane.SIDD.Measurement.PlaneProjection.ReferencePoint;
    assert.throws(() => parse(plane), /Reference row/);
});
