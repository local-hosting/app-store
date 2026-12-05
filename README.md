# local App Store

A self-hosted app discovery interface for one-click installation of localhosting software.

## Run

```sh
cd app-store
node server.js
```

Open `http://127.0.0.1:4173`.

## Offline-first

The interface caches its shell and last approved catalog locally after a
successful load. Cached entries expire when their evidence expires; without a
cached approved catalog, no apps are listed. Installation requires the local
server and Podman. New images generally require internet access.

## Listing and install policy

The store lists candidates only when a current OSV lookup of a public Git
commit reports no matches. Repository links are inferred from the directory
and are **not verified**. This lookup is limited: OSV can return no matches
when it has no coverage; dependencies and images are not scanned. A listed
candidate is not necessarily a self-hostable web app and is not certified safe.
All candidates with any OSV matches are excluded, regardless of severity.
Results expire after 30 days, including offline cached entries.

Listing does not grant installation approval. The installer separately requires
a reviewed pinned recipe and the vulnerability evidence below. The current
catalog has no reviewed install evidence, so **no apps are installable**.
Missing, failed, future-dated, or 30-day-old required evidence blocks installation.
Signature/provenance and Scorecard evidence are optional, but a recorded failed
signature/provenance verification for the reviewed artifact blocks it. This also
applies to offline cached entries. The score is informational and cannot override
the gate; no score guarantees safety.

The locally maintained `catalog/trust-evidence.json` maps slugs to reviewed
evidence. Each entry must contain:

- `review`: `reviewer`, ISO `reviewedAt`, `sourceUrl` (GitHub repository),
  40-character `sourceCommit`, and `recipeSha256` (from
  `recipeHash(app)` in `lib/trust.js`).
- `image`: `reference` (an image reference ending in `@sha256:<digest>`) and
  `digest`. The reviewed Compose recipe must contain exactly this one image
  and no build directive.
- `reports`: `socket`, `osv`, and `image` are required; `provenance` and
  `scorecard` are optional. Each supplied, usable passing report
  requires `status: "pass"`, an HTTPS `url` to its evidence, ISO `checkedAt`,
  the same `digest` and `sourceCommit`, and a normalized `score` from 0 to 100.
  Socket, OSV, and image reports also require integer `high: 0` and
  `critical: 0`. Provenance must represent successful signature and provenance
  verification for that digest, not just the presence of a signature.

The composite is the weighted mean of available normalized inputs: Socket 20,
OSV 20, image scanning 25, signature/provenance 20, and Scorecard 15. Missing,
stale, or mismatched optional inputs are excluded, not scored as safe. The UI
shows the percentage of total signal weight available and each report link.

**Most evidence is still an administrative input, not a scanner integration.**
These fields are attestations that a maintainer must verify against actual reports,
the exact pinned artifact and source commit, and the complete install recipe.
There is currently no automated Socket, OSV, image scan, or signature verification.
Do not populate them based solely on
directory metadata or self-reported scores. Collecting cloud scans may upload
dependency information and requires appropriate consent. Treat the evidence
file and catalog as trusted administrative inputs; changing them can bypass
this policy.

Run `npm run trust:audit` for admission reasons. After recording a reviewed
source commit and pinned image digest, `npm run trust:scorecard -- <slug>`
retrieves the public OpenSSF Scorecard result. It accepts a result only when its
repository and commit match the review and the report is less than 30 days old.
It updates only the Scorecard component; a failed fetch leaves prior evidence
unchanged and exits unsuccessfully. Scorecard assesses repository practices,
not the container image or its provenance. The digest on the report associates
it with the reviewed entry; it does not prove a source-to-image relationship.
The Scorecard API often reports a different commit than a pinned release, in
which case it cannot satisfy this policy.

To collect preliminary public repository links and Scorecard results before
review, run `npm run trust:discover` (or add catalog slugs after `--`). This
contacts the public alternatives directory and OpenSSF Scorecard and saves
candidate information to `catalog/scorecard-discovery.json`. Links are inferred
from directory pages and can be missing or ambiguous; they are not verified
upstream mappings. Results do not alter trust evidence, establish source-to-image
provenance, or admit any app. Network failures are reported and make the
command exit unsuccessfully.

Run `npm run trust:osv-commits` to resolve unambiguous candidates' public Git
HEAD commits and look them up in OSV. It stores results in
`catalog/osv-commit-checks.json`; it sends commit hashes to OSV, not source
code. Failed checks are removed and the command exits unsuccessfully.
`npm run trust:verify` rechecks the pinned commits of listed entries and fails
on new OSV matches, network errors, or fewer than 50 eligible listings.
Expired evidence is excluded from listings. The checked-in GitHub Actions workflow runs tests and verification on
pushes, pull requests, and daily. Scheduled verification does not update the
checked-in data or automatically unlist newly affected apps; refresh it and
submit the changes separately. The workflow
will take effect only after this project is hosted in a GitHub repository.

## Install behavior

Use **Podman setup** in the App Store header or sidebar to detect the local
platform. The setup guide shows both Desktop and CLI install options, recommends
Podman Desktop first, and provides Podman machine initialization instructions
after either install.
macOS uses Podman machine commands, Windows uses Podman Desktop or the Podman
machine workflow, and Linux receives a distribution-aware package command.
The App Store does not run package managers or require sudo automatically.

App Store is Docker-free and Podman-first. Podman is rootless and daemonless on
Linux, and uses an isolated Podman machine on macOS and Windows. Directory-only
entries are not shown until they have an eligible reviewed recipe and evidence.

The store never elevates privileges, runs sudo, edits system files, or installs
packages behind the user's back. It listens only on `127.0.0.1`.

## macOS menu-bar app

Build the menu-bar launcher with:

```sh
npm run mac:build
open "macos/build/Local App Store.app"
```

## Tauri desktop app

Run the native macOS app shell:

```sh
npm run desktop:dev
```

Build it as a macOS application:

```sh
npm run desktop:build
```

The app runs the store server locally, opens the browser UI, and exposes
**Install Podman Desktop**. The desktop download is opened only after the user
chooses the menu item. The app is unsigned until it is packaged and notarized
for distribution.

## MCP server

The catalog exposes an MCP tool named `recommend_apps`. It recommends an existing catalog app when a user describes a task instead of creating a new app immediately.

Run it with:

```sh
node app-store/mcp-server.js
```

Example MCP configuration:

```json
{
  "mcpServers": {
    "local-app-store": {
      "command": "node",
      "args": ["/absolute/path/to/local-hosting/app-store/mcp-server.js"]
    }
  }
}
```

## Test

```sh
npm test
```
