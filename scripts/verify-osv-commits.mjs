import { readFile } from "node:fs/promises";
import { checkCommit } from "../lib/osv-commit.js";
import { getCatalog } from "../lib/catalog.js";

const checks = JSON.parse(await readFile(new URL("../catalog/osv-commit-checks.json", import.meta.url), "utf8"));
const apps = await getCatalog();
const targets = apps.map((app) => ({ slug: app.slug, check: checks[app.slug] }));
let next = 0;
let failures = 0;
async function worker() {
  while (next < targets.length) {
    const { slug, check } = targets[next++];
    try {
      const current = await checkCommit(check.repository, check.commit);
      if (current.findings.length) throw new Error(`${current.findings.length} OSV matches now reported`);
      console.log(`${slug}: no OSV Git-commit matches`);
    } catch (error) {
      failures++;
      console.error(`${slug}: ${error.message}`);
    }
  }
}
await Promise.all(Array.from({ length: Math.min(4, targets.length) }, worker));
console.log(`Verified ${targets.length - failures} of ${targets.length} listings against OSV.`);
if (targets.length < 50) {
  console.error("Fewer than 50 listings have current OSV evidence.");
  failures++;
}
if (failures) process.exitCode = 1;
