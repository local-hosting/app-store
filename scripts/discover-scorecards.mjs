import { readFile, writeFile, rename, unlink } from "node:fs/promises";
import { discoverScorecard } from "../lib/discovery.js";

const catalogUrl = new URL("../catalog/apps.json", import.meta.url);
const outputUrl = new URL("../catalog/scorecard-discovery.json", import.meta.url);
const apps = JSON.parse(await readFile(catalogUrl, "utf8"));
const requested = process.argv.slice(2);
const known = new Set(apps.map((app) => app.slug));
if (requested.some((slug) => !known.has(slug))) {
  throw new Error("All requested slugs must exist in the catalog");
}
const targets = requested.length ? [...new Set(requested)] : [...known];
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
async function worker() {
  while (next < targets.length) {
    const slug = targets[next++];
    try {
      results[slug] = { ...await discoverScorecard(slug), fetchedAt: new Date().toISOString() };
      console.log(`${slug}: ${results[slug].status}`);
    } catch (error) {
      failures++;
      results[slug] = { status: "error", error: error.message, fetchedAt: new Date().toISOString() };
      console.error(`${slug}: ${error.message}`);
    }
  }
}
await Promise.all(Array.from({ length: Math.min(4, targets.length) }, worker));
const temporary = new URL(`scorecard-discovery.${process.pid}.tmp`, outputUrl);
try {
  await writeFile(temporary, `${JSON.stringify(results, null, 2)}\n`, { flag: "wx" });
  await rename(temporary, outputUrl);
} finally {
  await unlink(temporary).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
}
console.log(`Examined ${targets.length} entries; ${failures} requests failed. Discovery does not admit apps.`);
if (failures) process.exitCode = 1;
