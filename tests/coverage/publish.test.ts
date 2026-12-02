/** Publication checks run offline against temporary reports and a fake GitHub API. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const publish = require("../../scripts/publish-coverage.cjs");

/** Create reports and record remote mutations without making network calls. */
function fixture() {
    const directory = mkdtempSync(path.join(tmpdir(), "nova-badge-test-"));
    const calls: { name: string; args: any }[] = [];
    const summary = { total: { lines: { covered: 3, total: 4, pct: 75 } } };
    writeFileSync(
        path.join(directory, "repository-summary.json"),
        JSON.stringify(summary)
    );
    writeFileSync(
        path.join(directory, "badge.json"),
        JSON.stringify({
            schemaVersion: 1,
            label: "coverage",
            message: "75.00%",
            color: "yellow"
        })
    );
    writeFileSync(
        path.join(directory, "badge.svg"),
        '<svg xmlns="http://www.w3.org/2000/svg"><title>coverage: 75.00%</title></svg>'
    );
    const mutation = (name: string, data: object) => async (args: any) => {
        calls.push({ name, args });
        return { data };
    };
    const git = {
        getRef: async ({ ref }: { ref: string }) => {
            if (ref === "heads/main")
                return { data: { object: { sha: "current" } } };
            throw Object.assign(new Error("No coverage branch"), {
                status: 404
            });
        },
        getCommit: async () => ({ data: { tree: { sha: "old-tree" } } }),
        createTree: mutation("tree", { sha: "new-tree" }),
        createCommit: mutation("commit", { sha: "new-commit" }),
        createRef: mutation("create", {}),
        updateRef: mutation("update", {})
    };
    return {
        directory,
        calls,
        git,
        options: {
            github: { rest: { git } },
            context: {
                repo: { owner: "test", repo: "plugin" },
                sha: "current"
            },
            core: { info() {} }
        },
        close: () => rmSync(directory, { recursive: true, force: true })
    };
}

test("first publication creates a coverage branch with validated reports", async () => {
    const f = fixture();
    try {
        await publish(f.options, f.directory);
        assert.deepEqual(
            f.calls.map(call => call.name),
            ["tree", "commit", "create"]
        );
        assert.equal(f.calls[0].args.tree[0].path, "coverage.svg");
        assert.equal(
            JSON.parse(f.calls[0].args.tree[1].content).message,
            "75.00%"
        );
        assert.equal(f.calls[2].args.ref, "refs/heads/coverage");
    } finally {
        f.close();
    }
});

test("stale builds cannot replace the current badge", async () => {
    const f = fixture();
    try {
        f.options.context.sha = "old";
        await publish(f.options, path.join(f.directory, "missing"));
        assert.deepEqual(f.calls, []);
    } finally {
        f.close();
    }
});

test("invalid or mismatched coverage never reaches a write API", async () => {
    const f = fixture();
    try {
        writeFileSync(
            path.join(f.directory, "badge.json"),
            '{"schemaVersion":1,"message":"100.00%"}'
        );
        await assert.rejects(publish(f.options, f.directory), /does not match/);
        writeFileSync(
            path.join(f.directory, "repository-summary.json"),
            '{"total":{"lines":{"total":0,"covered":0,"pct":100}}}'
        );
        await assert.rejects(
            publish(f.options, f.directory),
            /invalid coverage/
        );
        assert.deepEqual(f.calls, []);
    } finally {
        f.close();
    }
});

test("unchanged coverage avoids another commit", async () => {
    const f = fixture();
    try {
        f.git.getRef = async () => ({ data: { object: { sha: "current" } } });
        f.git.getCommit = async () => ({ data: { tree: { sha: "new-tree" } } });
        await publish(f.options, f.directory);
        assert.deepEqual(
            f.calls.map(call => call.name),
            ["tree"]
        );
    } finally {
        f.close();
    }
});

test("existing coverage updates without force-pushing", async () => {
    const f = fixture();
    try {
        f.git.getRef = async () => ({ data: { object: { sha: "current" } } });
        await publish(f.options, f.directory);
        assert.deepEqual(
            f.calls.map(call => call.name),
            ["tree", "commit", "update"]
        );
        assert.equal(f.calls[2].args.force, false);
        assert.deepEqual(f.calls[1].args.parents, ["current"]);
    } finally {
        f.close();
    }
});
