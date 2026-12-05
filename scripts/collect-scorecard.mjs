import { readFile, writeFile, rename, unlink } from "node:fs/promises";
import { collectScorecard } from "../lib/scorecard.js";

const slugs = process.argv.slice(2);
if (!slugs.length || slugs.some((slug) => !/^[a-z0-9-]+$/.test(slug))) {
  console.error("Usage: node scripts/collect-scorecard.mjs <reviewed-app-slug> [...]");
  process.exitCode = 1;
} else {
  const path = new URL("../catalog/trust-evidence.json", import.meta.url);
  const evidence = JSON.parse(await readFile(path, "utf8"));
  let failures = 0;
  let successes = 0;
  for (const slug of [...new Set(slugs)]) {
    try {
      if (!evidence[slug]) throw new Error("No reviewed evidence entry exists");
      const report = await collectScorecard(evidence[slug]);
      evidence[slug].reports ??= {};
      evidence[slug].reports.scorecard = report;
      successes++;
      console.log(`${slug}: Scorecard ${report.score}/100, checked ${report.checkedAt}`);
    } catch (error) {
      failures++;
      console.error(`${slug}: ${error.message}`);
    }
  }
  if (successes) {
    const temporary = new URL(`trust-evidence.${process.pid}.tmp`, path);
    try {
      await writeFile(temporary, `${JSON.stringify(evidence, null, 2)}\n`, { flag: "wx" });
      await rename(temporary, path);
    } finally {
      await unlink(temporary).catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
    }
  }
  if (failures) process.exitCode = 1;
}
