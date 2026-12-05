import test from "node:test";
import assert from "node:assert/strict";
import { discoverScorecard, repositoryCandidates } from "../lib/discovery.js";

test("discovers distinct GitHub repository candidates", () => {
  assert.deepEqual(repositoryCandidates('https://github.com/acme/app and https://github.com/acme/app/issues'), [
    "https://github.com/acme/app",
  ]);
});

test("collects Scorecard candidates without claiming reviewed evidence", async () => {
  const mockFetch = async (url) => url.includes("opensourcealternatives")
    ? { ok: true, text: async () => "https://github.com/acme/app" }
    : { ok: true, json: async () => ({
      repo: { name: "github.com/acme/app", commit: "a".repeat(40) }, score: 7, date: "2026-12-01",
    }) };
  const result = await discoverScorecard("app", { fetchImpl: mockFetch });
  assert.equal(result.status, "candidate");
  assert.equal(result.scorecard.score, 7);
  assert.equal("review" in result, false);
  assert.equal("digest" in result.scorecard, false);
});

test("does not choose between ambiguous candidates", async () => {
  const result = await discoverScorecard("app", {
    fetchImpl: async () => ({ ok: true, text: async () => "https://github.com/acme/app https://github.com/other/app" }),
  });
  assert.equal(result.status, "needs-repository-review");
  assert.equal(result.candidates.length, 2);
});

test("rejects unsuccessful requests and unrelated results", async () => {
  await assert.rejects(discoverScorecard("app", {
    fetchImpl: async () => ({ ok: false, status: 500 }),
  }), /HTTP 500/);
  let count = 0;
  await assert.rejects(discoverScorecard("app", {
    fetchImpl: async () => ++count === 1
      ? { ok: true, text: async () => "https://github.com/acme/app" }
      : { ok: true, json: async () => ({ repo: { name: "github.com/other/app" }, score: 9, date: "2026-12-01" }) },
  }), /Invalid Scorecard/);
});
