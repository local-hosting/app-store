import { readFile } from "node:fs/promises";
import { assessTrust } from "../lib/trust.js";

const [apps, evidence] = await Promise.all([
  readFile(new URL("../catalog/apps.json", import.meta.url), "utf8").then(JSON.parse),
  readFile(new URL("../catalog/trust-evidence.json", import.meta.url), "utf8").then(JSON.parse),
]);
let admitted = 0;
for (const app of apps) {
  const result = assessTrust(app, evidence[app.slug]);
  if (result.admitted) admitted++;
  console.log(`${app.slug}: ${result.admitted ? `admitted (${result.score}/100)` : result.reasons.join("; ")}`);
}
console.log(`Admitted ${admitted} of ${apps.length} apps.`);
