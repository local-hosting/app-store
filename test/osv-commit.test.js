import test from "node:test";
import assert from "node:assert/strict";
import { checkRepository, listingFromCheck } from "../lib/osv-commit.js";

const repo = "https://github.com/example/app";
const commit = "a".repeat(40);
const now = Date.parse("2026-12-05T12:00:00Z");
const discovery = { candidates: [repo] };
const check = { repository: repo, commit, checkedAt: "2026-12-05T00:00:00Z", findings: [] };

test("only current, unambiguous zero-match lookups qualify for listing", () => {
  assert.equal(listingFromCheck(check, discovery, now).commit, commit);
  assert.equal(listingFromCheck({ ...check, findings: ["GHSA-123"] }, discovery, now), null);
  assert.equal(listingFromCheck(check, { candidates: [repo, "https://github.com/other/app"] }, now), null);
  assert.equal(listingFromCheck(check, discovery, now + 31 * 86400_000), null);
  assert.equal(listingFromCheck({ ...check, checkedAt: "2026-12-06T00:00:00Z" }, discovery, now), null);
});

test("looks up the resolved commit and handles OSV pagination", async () => {
  const requests = [];
  const fetchImpl = async (_, options) => {
    requests.push(JSON.parse(options.body));
    return {
      ok: true,
      json: async () => requests.length === 1
        ? { vulns: [{ id: "GHSA-first" }], next_page_token: "next" }
        : { vulns: [{ id: "GHSA-second" }] },
    };
  };
  const result = await checkRepository(repo, { fetchImpl, resolveHead: async () => commit });
  assert.deepEqual(result.findings, ["GHSA-first", "GHSA-second"]);
  assert.deepEqual(requests, [{ commit }, { commit, page_token: "next" }]);
});

test("does not turn failures or malformed responses into zero matches", async () => {
  await assert.rejects(checkRepository(repo, { resolveHead: async () => commit, fetchImpl: async () => ({ ok: false, status: 500 }) }), /HTTP 500/);
  await assert.rejects(checkRepository(repo, {
    resolveHead: async () => commit,
    fetchImpl: async () => ({ ok: true, json: async () => ({ vulns: "invalid" }) }),
  }), /Invalid OSV/);
  await assert.rejects(checkRepository("https://example.com/a/b"), /Invalid GitHub/);
});
