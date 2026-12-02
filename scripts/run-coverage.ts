/** Collect repository-owned TypeScript and Python coverage without changing tests. */
import { spawnSync } from "node:child_process";
import {
    existsSync,
    mkdirSync,
    readFileSync,
    rmSync,
    writeFileSync
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
process.chdir(root);
const output = path.join(root, "coverage");
const hasPython = existsSync(".coveragerc");
const configuration = JSON.parse(readFileSync("package.json", "utf8"));
const developmentPython = path.join(
    homedir(),
    ".nova",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python3"
);
const python =
    process.env.NOVA_TEST_PYTHON ??
    (existsSync(developmentPython)
        ? developmentPython
        : process.platform === "win32"
          ? "python"
          : "python3");
const env: NodeJS.ProcessEnv = { ...process.env, NOVA_TEST_PYTHON: python };

/** Run one command with the coverage environment, stopping on errors. */
function run(command: string, args: string[], environment = env) {
    const result = spawnSync(command, args, {
        cwd: root,
        env: environment,
        stdio: "inherit"
    });
    if (result.error) throw result.error;
    if (result.status !== 0)
        throw new Error(
            `${command} failed (${result.signal ?? result.status}).`
        );
}

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
if (hasPython) {
    // Preflight before adding the startup hook: missing coverage must fail clearly.
    run(
        python,
        [
            "-c",
            "import coverage; print('Python coverage:', coverage.__version__)"
        ],
        { ...process.env }
    );
    mkdirSync(path.join(output, "python"), { recursive: true });
    env.COVERAGE_PROCESS_START = path.join(root, ".coveragerc");
    env.COVERAGE_FILE = path.join(output, "python", ".coverage");
    env.PYTHONPATH = [path.join(root, "tests/coverage"), process.env.PYTHONPATH]
        .filter(Boolean)
        .join(path.delimiter);
    const toolkit = path.join(
        root,
        ".nova-host/app/electron-assets/scientific/backend"
    );
    if (!env.NOVA_SCIENTIFIC_TOOLKIT && existsSync(toolkit))
        env.NOVA_SCIENTIFIC_TOOLKIT = toolkit;
}

// npm_execpath avoids Windows .cmd quoting and preserves the invoking npm version.
const npm = process.env.npm_execpath;
if (!npm) throw new Error("Run this script with npm run test:coverage.");
run(process.execPath, [
    path.join(root, "node_modules/c8/bin/c8.js"),
    process.execPath,
    npm,
    "test"
]);
if (hasPython && configuration.scripts["test:python"]) {
    run(
        python,
        existsSync("scripts/test-python.py")
            ? ["scripts/test-python.py"]
            : ["-m", "unittest", "discover", "-s", "tests/python", "-v"]
    );
}

// Reporting processes must not start another coverage collector through sitecustomize.
const reportEnv = { ...env };
delete reportEnv.COVERAGE_PROCESS_START;
if (hasPython) {
    for (const args of [["combine"], ["html"], ["json"], ["xml"], ["report"]]) {
        run(python, ["-m", "coverage", ...args], reportEnv);
    }
}

/** Validate counts before publishing; empty or corrupt reports never become badges. */
function lines(covered: number, total: number) {
    if (
        !Number.isInteger(total) ||
        total <= 0 ||
        !Number.isInteger(covered) ||
        covered < 0 ||
        covered > total
    ) {
        throw new Error("Missing or invalid line coverage counts.");
    }
    return { covered, total, pct: Math.round((covered / total) * 10000) / 100 };
}

const javascript = JSON.parse(
    readFileSync("coverage/typescript/coverage-summary.json", "utf8")
).total.lines;
const scopes: Record<string, ReturnType<typeof lines>> = {
    typescript: lines(javascript.covered, javascript.total)
};
if (hasPython) {
    const totals = JSON.parse(
        readFileSync("coverage/python/coverage.json", "utf8")
    ).totals;
    scopes.python = lines(totals.covered_lines, totals.num_statements);
}
const total = lines(
    Object.values(scopes).reduce((sum, value) => sum + value.covered, 0),
    Object.values(scopes).reduce((sum, value) => sum + value.total, 0)
);
writeFileSync(
    "coverage/repository-summary.json",
    JSON.stringify({ total: { lines: total }, scopes }, null, 2) + "\n"
);
writeFileSync(
    "coverage/badge.json",
    JSON.stringify(
        {
            schemaVersion: 1,
            label: "coverage",
            message: `${total.pct.toFixed(2)}%`,
            color:
                total.pct >= 90
                    ? "brightgreen"
                    : total.pct >= 80
                      ? "green"
                      : total.pct >= 70
                        ? "yellow"
                        : "red"
        },
        null,
        2
    ) + "\n"
);
const color =
    total.pct >= 90
        ? "#4c1"
        : total.pct >= 80
          ? "#97ca00"
          : total.pct >= 70
            ? "#dfb317"
            : "#e05d44";
writeFileSync(
    "coverage/badge.svg",
    `<svg xmlns="http://www.w3.org/2000/svg" width="130" height="20" role="img" aria-label="coverage: ${total.pct.toFixed(2)}%"><title>coverage: ${total.pct.toFixed(2)}%</title><rect width="130" height="20" rx="3" fill="#555"/><path d="M65 0h62a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H65z" fill="${color}"/><g fill="#fff" text-anchor="middle" font-family="Verdana,Arial,sans-serif" font-size="11"><text x="32.5" y="14">coverage</text><text x="97.5" y="14">${total.pct.toFixed(2)}%</text></g></svg>\n`
);
const links =
    `<li><a href="typescript/index.html">TypeScript (Istanbul)</a></li>` +
    (hasPython ? `<li><a href="python/index.html">Python</a></li>` : "");
writeFileSync(
    "coverage/index.html",
    `<!doctype html><html lang="en"><meta charset="utf-8"><title>Repository coverage</title><h1>Line coverage: ${total.pct.toFixed(2)}%</h1><p>${total.covered} / ${total.total} measured lines covered.</p><ul>${links}</ul></html>\n`
);
console.log(
    `Repository line coverage: ${total.pct.toFixed(2)}% (${total.covered}/${total.total})`
);
if (process.env.GITHUB_STEP_SUMMARY) {
    writeFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        `## Repository line coverage\n\n| Scope | Lines covered | Coverage |\n| --- | --- | --- |\n${Object.entries(
            { ...scopes, total }
        )
            .map(
                ([name, value]) =>
                    `| ${name} | ${value.covered}/${value.total} | ${value.pct.toFixed(2)}% |`
            )
            .join("\n")}\n`,
        { flag: "a" }
    );
}
