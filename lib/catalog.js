import { readFile } from "node:fs/promises";
import { assessTrust } from "./trust.js";
import { listingFromCheck } from "./osv-commit.js";

export async function getCatalog() {
  const url = new URL("../catalog/apps.json", import.meta.url);
  const evidenceUrl = new URL("../catalog/trust-evidence.json", import.meta.url);
  const [apps, evidence, discovery, checks] = await Promise.all([
    readFile(url, "utf8").then(JSON.parse),
    readFile(evidenceUrl, "utf8").then(JSON.parse),
    readFile(new URL("../catalog/scorecard-discovery.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../catalog/osv-commit-checks.json", import.meta.url), "utf8").then(JSON.parse),
  ]);
  return apps.flatMap((app) => {
    const trust = assessTrust(app, evidence[app.slug]);
    const listing = listingFromCheck(checks[app.slug], discovery[app.slug]);
    if (!listing) return [];
    return [{
      ...app,
      ...(!trust.admitted ? { compose: undefined, install: { mode: "unavailable", runtime: "Not approved" } } : {}),
      trust,
      listing,
      certification: trust.admitted ? "verified" : "trusted",
    }];
  });
}

export function recommendApps(apps, request, limit = 5) {
  const terms = request
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((term) => term.length > 1);

  return apps
    .map((app) => {
      const haystack = [
        app.name,
        app.tagline,
        app.description,
        app.category,
        ...app.tags,
      ].join(" ").toLowerCase();
      const score = terms.reduce((total, term) => {
        if (haystack.includes(term)) return total + (app.name.toLowerCase().includes(term) ? 3 : 1);
        return total;
      }, 0);
      return { app, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ app, score }) => ({ ...app, matchScore: score }));
}
