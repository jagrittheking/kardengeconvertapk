import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const reposDir = path.join(rootDir, "repos");
const outPath = path.join(rootDir, "public", "repos-index.json");

const repoIds = ["frida", "jadx", "apktool", "ghidra"];
const index = {};

function walk(dir, baseDir, out) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, baseDir, out);
    } else if (entry.isFile()) {
      out.push(path.relative(baseDir, full).replace(/\\/g, "/"));
    }
  }
}

for (const id of repoIds) {
  const repoPath = path.join(reposDir, id);
  if (fs.existsSync(repoPath)) {
    const files = [];
    walk(repoPath, repoPath, files);
    files.sort();
    index[id] = files;
    console.log(`[${id}] indexed ${files.length} files`);
  }
}

fs.writeFileSync(outPath, JSON.stringify(index));
const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
console.log(`Wrote ${outPath} (${sizeKb} KB)`);
