import { cpSync, mkdirSync } from "node:fs";

mkdirSync("dist", { recursive: true });
cpSync("plugin.json", "dist/plugin.json");
cpSync("requirements.txt", "dist/requirements.txt");
cpSync("backend", "dist/backend", {
    recursive: true,
    filter: file => !file.includes("__pycache__") && !file.endsWith(".pyc")
});
