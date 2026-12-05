import { readFile, writeFile, rename, unlink } from "node:fs/promises";
import { checkRepository } from "../lib/osv-commit.js";

const base = new URL("../catalog/", import.meta.url);
const discovery = JSON.parse(await readFile(new URL("scorecard-discovery.json", base), "utf8"));
const outputUrl = new URL("osv-commit-checks.json", base);
const requested = process.argv.slice(2);
const targets = requested.length
  ? [...new Set(requested)]
  : Object.keys(discovery).filter((slug) => discovery[slug]?.candidates?.length === 1);
if (targets.some((slug) => !Object.hasOwn(discovery, slug))) throw new Error("Unknown discovery slug");
let previous;
try {
  previous = JSON.parse(await readFile(outputUrl, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  previous = {};
}
const results = { ...previous };
let next = 0;
let failures = 0;
let checked = 0;
async function worker() {
  while (next < targets.length) {
    const slug = targets[next++];
    const candidates = discovery[slug]?.candidates;
    if (candidates?.length !== 1) {
      delete results[slug];
      console.error(`${slug}: no unambiguous repository candidate`);
      failures++;
      continue;
    }
    try {
      results[slug] = await checkRepository(candidates[0]);
      checked++;
      console.log(`${slug}: ${results[slug].findings.length} OSV Git-commit matches`);
    } catch (error) {
      delete results[slug];
      failures++;
      console.error(`${slug}: ${error.message}`);
    }
  }
}
await Promise.all(Array.from({ length: Math.min(4, targets.length) }, worker));
const temporary = new URL(`osv-commit-checks.${process.pid}.tmp`, base);
try {
  await writeFile(temporary, `${JSON.stringify(results, null, 2)}\n`, { flag: "wx" });
  await rename(temporary, outputUrl);
} finally {
  await unlink(temporary).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
}
console.log(`Checked ${checked} repositories; ${failures} failed or had ambiguous candidates.`);
if (failures) process.exitCode = 1;
