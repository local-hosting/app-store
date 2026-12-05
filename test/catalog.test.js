import test from "node:test";
import assert from "node:assert/strict";
import { getCatalog, recommendApps } from "../lib/catalog.js";
import { assessTrust, recipeHash } from "../lib/trust.js";

const now = Date.parse("2026-12-05T12:00:00Z");
const digest = `sha256:${"a".repeat(64)}`;
const commit = "b".repeat(40);
const app = {
  slug: "example",
  name: "Example",
  tagline: "Private notes",
  description: "Local knowledge",
  category: "Productivity",
  tags: ["notes"],
  install: { mode: "podman" },
  compose: `services:\n  app:\n    image: example/app@${digest}\n`,
};

function evidence() {
  const report = {
    digest, sourceCommit: commit, checkedAt: new Date(now).toISOString(),
    url: "https://example.com/report", status: "pass", score: 80, high: 0, critical: 0,
  };
  return {
    image: { reference: `example/app@${digest}`, digest },
    review: {
      recipeSha256: recipeHash(app), sourceUrl: "https://github.com/example/app",
      sourceCommit: commit, reviewer: "reviewer", reviewedAt: new Date(now).toISOString(),
    },
    reports: Object.fromEntries(["socket", "osv", "image", "provenance", "scorecard"].map((key) => [key, { ...report }])),
  };
}

test("catalog recommendations never bypass the install trust gate", async () => {
  const apps = await getCatalog();
  for (const app of recommendApps(apps, "notes")) {
    if (!app.trust.admitted) assert.equal(app.install.mode, "unavailable");
    assert.ok(app.listing);
  }
});

test("complete matching evidence admits an app and produces weighted signals", () => {
  const data = evidence();
  data.reports.image.score = 100;
  const trust = assessTrust(app, data, now);
  assert.equal(trust.admitted, true);
  assert.equal(trust.score, 85);
  assert.equal(trust.components.length, 5);
  assert.equal(trust.validUntil, "2027-01-04T12:00:00.000Z");
});

test("gate fails closed for missing, stale, future, or failing evidence", () => {
  for (const change of [
    (data) => { delete data.reports.socket; },
    (data) => { data.reports.osv.checkedAt = "2026-11-05T12:00:00Z"; },
    (data) => { data.reports.image.checkedAt = "2026-12-06T12:00:00Z"; },
    (data) => { data.reports.image.high = 1; },
    (data) => { data.reports.provenance.status = "fail"; },
    (data) => { data.review.recipeSha256 = "0".repeat(64); },
  ]) {
    const data = evidence();
    change(data);
    assert.equal(assessTrust(app, data, now).admitted, false);
  }
});

test("optional evidence is excluded from the score rather than treated as safe", () => {
  const data = evidence();
  delete data.reports.provenance;
  data.reports.scorecard.digest = `sha256:${"c".repeat(64)}`;
  const trust = assessTrust(app, data, now);
  assert.equal(trust.admitted, true);
  assert.equal(trust.score, 80);
  assert.equal(trust.coverage, 65);
  assert.equal(trust.components.find((item) => item.key === "provenance").score, null);
  assert.equal(trust.components.find((item) => item.key === "scorecard").score, null);
});

test("optional evidence expiry does not invalidate required evidence", () => {
  const data = evidence();
  data.reports.scorecard.checkedAt = "2026-12-01T12:00:00Z";
  assert.equal(assessTrust(app, data, now).validUntil, "2027-01-04T12:00:00.000Z");
  assert.equal(assessTrust(app, data, Date.parse("2026-12-31T12:00:00Z")).coverage, 85);
});

test("recipe or image changes invalidate review", () => {
  assert.equal(assessTrust({ ...app, compose: `${app.compose}  other:\n    image: other:latest\n` }, evidence(), now).admitted, false);
  const changed = { ...app, compose: `${app.compose}    build: .\n` };
  const data = evidence();
  data.review.recipeSha256 = recipeHash(changed);
  assert.equal(assessTrust(changed, data, now).admitted, false);
});
