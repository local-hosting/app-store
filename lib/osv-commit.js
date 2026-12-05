import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const REPOSITORY = /^https:\/\/github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;
const COMMIT = /^[a-f0-9]{40}$/;
const MAX_AGE = 30 * 24 * 60 * 60 * 1000;

export async function checkRepository(repository, { fetchImpl = fetch, resolveHead = gitHead } = {}) {
  if (!REPOSITORY.test(repository)) throw new Error("Invalid GitHub repository URL");
  const commit = await resolveHead(repository);
  return checkCommit(repository, commit, { fetchImpl });
}

export async function checkCommit(repository, commit, { fetchImpl = fetch } = {}) {
  if (!REPOSITORY.test(repository)) throw new Error("Invalid GitHub repository URL");
  if (!COMMIT.test(commit)) throw new Error("Could not resolve a full Git commit");
  const ids = [];
  let pageToken;
  for (let page = 0; page < 20; page++) {
    const body = pageToken ? { commit, page_token: pageToken } : { commit };
    const response = await fetchImpl("https://api.osv.dev/v1/query", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`OSV request failed: HTTP ${response.status}`);
    const data = await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data) ||
        (data.vulns !== undefined && (!Array.isArray(data.vulns) || data.vulns.some((v) => typeof v?.id !== "string"))) ||
        (data.next_page_token !== undefined && typeof data.next_page_token !== "string")) {
      throw new Error("Invalid OSV response");
    }
    ids.push(...(data.vulns || []).map((vulnerability) => vulnerability.id));
    pageToken = data.next_page_token;
    if (!pageToken) return { repository, commit, checkedAt: new Date().toISOString(), findings: ids };
  }
  throw new Error("OSV result exceeded pagination limit");
}

async function gitHead(repository) {
  const { stdout } = await run("git", ["-c", "credential.helper=", "ls-remote", "--exit-code", repository, "HEAD"], {
    timeout: 20_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    maxBuffer: 4096,
  });
  const match = /^([a-f0-9]{40})\s+HEAD\s*$/m.exec(stdout);
  if (!match) throw new Error("Git did not return a HEAD commit");
  return match[1];
}

export function listingFromCheck(check, discovery, now = Date.now()) {
  const checkedAt = Date.parse(check?.checkedAt);
  if (!REPOSITORY.test(check?.repository || "") || !COMMIT.test(check?.commit || "") ||
      discovery?.candidates?.length !== 1 || discovery.candidates[0] !== check.repository ||
      !Number.isFinite(checkedAt) || checkedAt > now || now - checkedAt >= MAX_AGE ||
      !Array.isArray(check?.findings) || check.findings.length !== 0) return null;
  return {
    repository: check.repository,
    commit: check.commit,
    checkedAt: check.checkedAt,
    validUntil: new Date(checkedAt + MAX_AGE).toISOString(),
    scope: "OSV Git-commit lookup only; dependencies and container images were not scanned.",
  };
}
