import test from "node:test";
import assert from "node:assert/strict";
import { collectScorecard } from "../lib/scorecard.js";

const commit = "b".repeat(40);
const digest = `sha256:${"a".repeat(64)}`;
const evidence = { review: { sourceUrl: "https://github.com/example/app", sourceCommit: commit }, image: { digest } };
const now = Date.parse("2026-12-05T12:00:00Z");
const result = { date: "2026-12-04", repo: { name: "github.com/example/app", commit }, score: 7.5 };
const response = (data) => async () => ({ ok: true, json: async () => data });

test("collects a current Scorecard for the reviewed source commit", async () => {
  const report = await collectScorecard(evidence, { fetchImpl: response(result), now });
  assert.equal(report.score, 75);
  assert.equal(report.sourceCommit, commit);
  assert.equal(report.digest, digest);
  assert.equal(report.checkedAt, "2026-12-04T00:00:00.000Z");
});

test("rejects mismatched, stale, malformed, or unavailable reports", async () => {
  for (const data of [
    { ...result, repo: { ...result.repo, commit: "c".repeat(40) } },
    { ...result, repo: { ...result.repo, name: "github.com/other/app" } },
    { ...result, date: "2026-10-01" },
    { ...result, score: -1 },
  ]) {
    await assert.rejects(collectScorecard(evidence, { fetchImpl: response(data), now }));
  }
  await assert.rejects(collectScorecard(evidence, {
    fetchImpl: async () => ({ ok: false, status: 404 }), now,
  }), /HTTP 404/);
});
