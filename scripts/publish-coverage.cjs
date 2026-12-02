/** Publish validated coverage from this run without changing the source branch. */
module.exports = async ({ github, context, core }, directory = "coverage") => {
    const fs = require("node:fs");
    const path = require("node:path");
    const repo = context.repo;
    const main = await github.rest.git.getRef({ ...repo, ref: "heads/main" });
    if (main.data.object.sha !== context.sha) {
        core.info(
            "A newer commit is on main; leaving its coverage badge unchanged."
        );
        return;
    }
    const summary = JSON.parse(
        fs.readFileSync(path.join(directory, "repository-summary.json"), "utf8")
    );
    const { covered, total, pct } = summary.total.lines;
    if (
        !Number.isInteger(total) ||
        total <= 0 ||
        !Number.isInteger(covered) ||
        covered < 0 ||
        covered > total ||
        !Number.isFinite(pct) ||
        Math.abs(pct - (covered / total) * 100) > 0.011
    ) {
        throw new Error("Refusing to publish invalid coverage.");
    }
    const badge = JSON.parse(
        fs.readFileSync(path.join(directory, "badge.json"), "utf8")
    );
    if (badge.schemaVersion !== 1 || badge.message !== `${pct.toFixed(2)}%`)
        throw new Error("Badge does not match the coverage summary.");
    let previous;
    try {
        previous = (
            await github.rest.git.getRef({ ...repo, ref: "heads/coverage" })
        ).data.object.sha;
    } catch (error) {
        if (error.status !== 404) throw error;
    }
    const parent = previous
        ? (await github.rest.git.getCommit({ ...repo, commit_sha: previous }))
              .data
        : undefined;
    const tree = await github.rest.git.createTree({
        ...repo,
        ...(parent ? { base_tree: parent.tree.sha } : {}),
        tree: [
            {
                path: "coverage.svg",
                mode: "100644",
                type: "blob",
                content: fs.readFileSync(
                    path.join(directory, "badge.svg"),
                    "utf8"
                )
            },
            {
                path: "coverage.json",
                mode: "100644",
                type: "blob",
                content: JSON.stringify(badge, null, 2) + "\n"
            },
            {
                path: "coverage-summary.json",
                mode: "100644",
                type: "blob",
                content: JSON.stringify(summary, null, 2) + "\n"
            }
        ]
    });
    if (parent?.tree.sha === tree.data.sha) return;
    const commit = await github.rest.git.createCommit({
        ...repo,
        message: `Coverage for ${context.sha}`,
        tree: tree.data.sha,
        parents: previous ? [previous] : []
    });
    if (previous) {
        await github.rest.git.updateRef({
            ...repo,
            ref: "heads/coverage",
            sha: commit.data.sha,
            force: false
        });
    } else {
        await github.rest.git.createRef({
            ...repo,
            ref: "refs/heads/coverage",
            sha: commit.data.sha
        });
    }
};
