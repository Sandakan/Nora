---
name: create-release
description: End-to-end guide and pre-release checklist for cutting a new Nora release. Use when asked to create a release, bump the app version, tag a release, or prepare a build for alpha, beta, or stable channels.
---

This skill guides you through preparing, verifying, versioning, and publishing a release in Nora.

## 1. Confirm Version, Release Type & Release Flags

Before making any changes, **always ask the user**:

1. **Target version** (e.g., `4.0.0-alpha.7`, `4.0.0-beta.1`, `4.0.0-stable`).
2. **Release type**: `alpha`, `beta`, or `stable`.
3. **Optional GitHub release callout flags** (`<!-- release-flags: ... -->`):
   - `prerelease` _(auto-enabled for `-alpha`, `-beta`, `-rc` tags)_ — Pre-release caution notice.
   - `db-reset` — Database upgrade / app-data folder deletion instructions (Windows, Linux, macOS).
   - `incomplete-major` — Notice that the release is an incomplete major-version preview.
   - `linux-untested` — Warning that the build was only tested on Windows and macOS.
   - `macos-signed` — Disables the default `xattr -cr /Applications/Nora.app` unsigned-build note.

> [!NOTE]
> Nora's GitHub Actions workflow (`.github/workflows/build.yml`) automatically marks tags containing `-alpha`, `-beta`, or `-rc` as GitHub **prereleases**. Stable releases use the `-stable` suffix (e.g., `4.0.0-stable`) or standard SemVer without a prerelease identifier.

---

## 2. Branch & Working Tree Readiness

1. Ensure any pending hotfix or feature branch intended for this release is committed (note: `.husky/pre-commit` runs `npm test` on every commit) and merged into `master`.
2. Switch to `master` and pull the latest changes:

```bash
git checkout master
git pull origin master
```

3. Verify the working tree is clean (`git status --short` produces no output). `npm version` will fail if there are uncommitted changes.

---

## 3. Update and Commit `CHANGELOG.md`

Update and commit `CHANGELOG.md` (and any pending docs/skills) **before** running `npm version` so the version bump commit stays clean:

1. Follow the `changelog-entry` skill (`.agents/skills/changelog-entry/SKILL.md`) to move any `## [Unreleased]` items (or add new notes) under `## [<version>] - YYYY-MM-DD`, add the `<!-- release-flags: ... -->` directive directly below the version header if any flags apply, and add the comparison link at the bottom of `CHANGELOG.md`.
2. Preview the CI-generated GitHub release body (without leaving an untracked `release-notes.md` behind):

```bash
node -e "import('./scripts/extract-changelog-notes.mjs').then(async (m) => { const fs = await import('node:fs'); console.log(m.extractChangelogNotes(fs.readFileSync('CHANGELOG.md', 'utf8'), '<version>')); })"
```

3. Format and verify `CHANGELOG.md` before staging:

```bash
npm run format-write CHANGELOG.md
npm run format-check
```

4. Commit the changelog update (`.husky/pre-commit` will run `npm test`):

```bash
git add CHANGELOG.md
git commit -m "chore: update changelog for version <version> release"
```

---

## 4. Pre-Release Verification Gates (Required)

Run the full local CI parity suite **before** bumping the version. Do not proceed if any command fails:

```bash
npm run format-check
npm run lint -- --deny-warnings
npm run typecheck
npm test
```

And run the Rust audio-engine tests (on Windows PowerShell 5, use `;` or separate commands rather than `&&`):

```powershell
cd audio-engine; cargo test
```

- `npm run format-check`: Verifies `oxfmt` formatting across the repo.
- `npm run lint -- --deny-warnings`: Verifies `oxlint` passes with zero warnings or errors.
- `npm run typecheck`: Runs `tsc --noEmit` for both `tsconfig.node.json` and `tsconfig.web.json`.
- `npm test`: Runs the Vitest suite.
- `cd audio-engine; cargo test`: Runs the Rust native audio engine unit/integration tests.

---

## 5. Bump Version & Create Git Tag

Use `npm version` to bump `package.json` and `package-lock.json`, create the release commit, and create the annotated `v<version>` tag automatically:

```bash
npm version <version> -m "Release v%s"
```

What this runs automatically (from `package.json`):

- `preversion`: `npm test`
- `version`: `npm install && npm run build` (rebuilds the Rust `audio-engine` in release mode and bundles Electron/Vite)
- Git commit (`Release v<version>`) and annotated tag (`v<version>`)

---

## 6. Confirm & Push to Trigger Release Build

**Always ask the user for explicit confirmation** before pushing to `origin`:

```bash
git push origin master --follow-tags
```

### Post-Push Notes

- Pushing a `v*` tag triggers `.github/workflows/build.yml`, which runs tests, builds installers for **Windows**, **macOS**, and **Linux**, extracts the matching section and gated callouts from `CHANGELOG.md` via `scripts/extract-changelog-notes.mjs`, and creates a **draft** GitHub release (marked as prerelease for `-alpha`, `-beta`, or `-rc` tags) with GitHub's auto-generated PR/contributor notes appended.
- Disabled callout blocks are still included in the draft release body inside `<!-- ... -->` comments so you can uncomment any of them directly in the GitHub Release editor before publishing.
- Remind the user to open the GitHub **Releases** page once the workflow finishes to review the artifacts/notes and **publish** the draft release.
