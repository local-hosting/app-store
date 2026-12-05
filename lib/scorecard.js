const MAX_AGE = 30 * 24 * 60 * 60 * 1000;

export async function collectScorecard(evidence, { fetchImpl = fetch, now = Date.now() } = {}) {
  const review = evidence?.review;
  const digest = evidence?.image?.digest;
  const match = /^https:\/\/github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)$/.exec(review?.sourceUrl || "");
  if (!match || !/^[a-f0-9]{40}$/.test(review?.sourceCommit || "") ||
      !/^sha256:[a-f0-9]{64}$/.test(digest || "")) {
    throw new Error("A reviewed GitHub source commit and pinned image digest are required");
  }
  const repository = `github.com/${match[1]}/${match[2]}`;
  const url = `https://api.securityscorecards.dev/projects/${repository}`;
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Scorecard request failed: HTTP ${response.status}`);
  const result = await response.json();
  const date = result.date;
  const checkedAt = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? `${date}T00:00:00.000Z` : "";
  const timestamp = Date.parse(checkedAt);
  if (result.repo?.name?.toLowerCase() !== repository.toLowerCase() ||
      result.repo?.commit !== review.sourceCommit ||
      !Number.isFinite(result.score) || result.score < 0 || result.score > 10 ||
      !Number.isFinite(timestamp) || timestamp > now || now - timestamp >= MAX_AGE ||
      new Date(timestamp).toISOString() !== checkedAt) {
    throw new Error("Scorecard result is invalid, stale, or does not match the reviewed commit");
  }
  return {
    status: "pass",
    score: result.score * 10,
    checkedAt,
    sourceCommit: review.sourceCommit,
    digest,
    url,
  };
}
