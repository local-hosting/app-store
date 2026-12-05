const REPO = /^https:\/\/github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)$/;

export function repositoryCandidates(html) {
  const found = new Set();
  for (const match of html.matchAll(/https:\/\/github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+/g)) {
    const url = match[0].replace(/[.,;]+$/, "");
    if (REPO.test(url)) found.add(url);
  }
  return [...found].sort();
}

export async function discoverScorecard(slug, { fetchImpl = fetch } = {}) {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error("Invalid app slug");
  const directoryUrl = `https://www.opensourcealternatives.to/item/${slug}`;
  const response = await fetchImpl(directoryUrl, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Directory request failed: HTTP ${response.status}`);
  const candidates = repositoryCandidates(await response.text());
  if (candidates.length !== 1) {
    return { directoryUrl, candidates, status: "needs-repository-review" };
  }
  const repository = candidates[0].replace("https://", "");
  const scorecardUrl = `https://api.securityscorecards.dev/projects/${repository}`;
  const scoreResponse = await fetchImpl(scorecardUrl, { signal: AbortSignal.timeout(20_000) });
  if (scoreResponse.status === 404) {
    return { directoryUrl, candidates, status: "scorecard-unavailable" };
  }
  if (!scoreResponse.ok) throw new Error(`Scorecard request failed: HTTP ${scoreResponse.status}`);
  const scorecard = await scoreResponse.json();
  if (scorecard.repo?.name?.toLowerCase() !== repository.toLowerCase() ||
      !/^[a-f0-9]{40}$/.test(scorecard.repo?.commit || "") ||
      !Number.isFinite(scorecard.score) || scorecard.score < 0 || scorecard.score > 10 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(scorecard.date || "") ||
      !Number.isFinite(Date.parse(`${scorecard.date}T00:00:00Z`))) {
    throw new Error("Invalid Scorecard response");
  }
  return {
    directoryUrl, candidates, status: "candidate",
    scorecard: { url: scorecardUrl, commit: scorecard.repo.commit, date: scorecard.date, score: scorecard.score },
  };
}
