import { createHash } from "node:crypto";

const DAY = 24 * 60 * 60 * 1000;
const MAX_AGE = 30 * DAY;
const DIGEST = /^sha256:[a-f0-9]{64}$/;
const HASH = /^[a-f0-9]{64}$/;
const SOURCES = [
  { key: "socket", label: "Socket", weight: 20, required: true },
  { key: "osv", label: "OSV", weight: 20, required: true },
  { key: "image", label: "Image vulnerabilities", weight: 25, required: true },
  { key: "provenance", label: "Signature and provenance", weight: 20 },
  { key: "scorecard", label: "OpenSSF Scorecard", weight: 15 },
];

export function recipeHash(app) {
  return createHash("sha256").update(JSON.stringify({
    slug: app.slug,
    compose: app.compose,
    install: app.install,
  })).digest("hex");
}

export function assessTrust(app, evidence, now = Date.now()) {
  const reasons = [];
  const review = evidence?.review;
  const image = evidence?.image;
  const digest = image?.digest;
  const hash = recipeHash(app);
  const imageLines = typeof app.compose === "string"
    ? app.compose.split("\n").filter((line) => /^\s*image\s*:/.test(line))
    : [];
  if (app.install?.mode !== "podman" || typeof app.compose !== "string") {
    reasons.push("No reviewed installable recipe");
  }
  if (!review || review.recipeSha256 !== hash || !HASH.test(review.recipeSha256) ||
      typeof review.reviewer !== "string" || !review.reviewer.trim() ||
      typeof review.sourceUrl !== "string" || !/^https:\/\/github\.com\/[^/]+\/[^/]+$/.test(review.sourceUrl) ||
      !/^[a-f0-9]{40}$/.test(review.sourceCommit || "") ||
      !fresh(review.reviewedAt, now)) {
    reasons.push("Missing, expired, or mismatched recipe review");
  }
  if (!image || typeof image.reference !== "string" || !DIGEST.test(digest || "") ||
      !image.reference.endsWith(`@${digest}`) ||
      imageLines.length !== 1 || imageLines[0].trim() !== `image: ${image.reference}` ||
      /^\s*build\s*:/m.test(app.compose || "")) {
    reasons.push("Recipe does not use the reviewed pinned image");
  }

  const components = SOURCES.map(({ key, label, weight, required = false }) => {
    const report = evidence?.reports?.[key];
    const matches = report && report.digest === digest && report.sourceCommit === review?.sourceCommit;
    const valid = matches && fresh(report.checkedAt, now) &&
      typeof report.url === "string" && /^https:\/\//.test(report.url) &&
      Number.isFinite(report.score) && report.score >= 0 && report.score <= 100 &&
      report.status === "pass";
    if (required && !valid) reasons.push(`${label} evidence missing, expired, or failed`);
    if (key === "provenance" && matches && report.status === "fail") {
      reasons.push("Signature or provenance verification failed");
    }
    if (required &&
        (!Number.isInteger(report?.high) || report.high !== 0 ||
         !Number.isInteger(report?.critical) || report.critical !== 0)) {
      reasons.push(`${label} has high or critical findings, or unknown severity`);
    }
    return { key, label, weight, required, score: valid ? report.score : null, checkedAt: valid ? report.checkedAt : null, url: valid ? report.url : null };
  });
  const admitted = reasons.length === 0;
  const available = components.filter((item) => item.score !== null);
  const coverage = available.reduce((sum, item) => sum + item.weight, 0);
  const validUntil = admitted
    ? new Date(Math.min(Date.parse(review.reviewedAt), ...available.filter((item) => item.required).map((item) =>
      Date.parse(item.checkedAt))) + MAX_AGE).toISOString()
    : null;
  const score = admitted
    ? Math.round(available.reduce((sum, item) => sum + item.score * item.weight, 0) / coverage)
    : null;
  return { admitted, score, coverage, components, validUntil, reasons };
}

function fresh(value, now) {
  if (typeof value !== "string") return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp <= now && now - timestamp < MAX_AGE;
}
