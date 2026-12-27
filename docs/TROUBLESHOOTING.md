# Troubleshooting & Common Issues

This document covers known development setup issues and their solutions when working with Nora.

---

## Development Setup Issues

### `Error: Electron uninstall` when starting dev server

#### Symptom

When running `npm run dev` or `npm start`, the dev server fails to start with the following error output:

```text
error during start dev server and electron app:
Error: Electron uninstall
    at getElectronPath (.../node_modules/electron-vite/dist/chunks/lib-6EHSwoSb.js:155:19)
    at startElectron (.../node_modules/electron-vite/dist/chunks/lib-6EHSwoSb.js:226:26)
```

#### Cause

`electron-vite` looks for `node_modules/electron/path.txt` to locate the `electron.exe` binary. This error occurs when `path.txt` is missing because Electron's `postinstall` download script (`install.js`) was skipped, interrupted, or blocked (e.g. by a locked `electron.exe` process or network issue during package installation or upgrade).

#### Solution

1. Ensure no background instances of `electron.exe` or Nora are currently running.
2. Manually execute Electron's binary download script:
   ```bash
   node node_modules/electron/install.js
   ```

---

### `npm error code ENOVERSIONS` / `No versions available for napi` when building audio engine

#### Symptom

When executing `npm run build:engine` or `npm run build:engine:debug`, the build fails immediately with:

```text
npm error code ENOVERSIONS
npm error No versions available for napi
```

#### Cause

1. **Uninstalled Workspace Dependencies**: The `audio-engine` directory is configured as an npm workspace. If `npm install` has not been run for the workspace, the `@napi-rs/cli` package and its `napi` binary symlink are missing from `node_modules/.bin`.
2. **Package Name vs Binary Name Mismatch**: The CLI executable is named `napi`, but the actual npm package is scoped as `@napi-rs/cli`. When `npx napi` is called without local binary availability, `npx` attempts to resolve and download a package named `napi` from the npm registry. The registry contains an empty/unversioned `napi` package, throwing `ENOVERSIONS`.

#### Solution

1. Install the workspace dependencies from the root repository:
   ```bash
   npm install -w audio-engine
   ```
2. In npm scripts or CLI execution, always qualify the package explicitly using `--package=@napi-rs/cli`:
   ```bash
   cd audio-engine && npx --package=@napi-rs/cli napi build --platform -o dist --release
   ```
3. Re-run the engine build to verify:
   ```bash
   npm run build:engine
   ```

---

## Database & Startup Issues

### `PGlite failed to initialize properly` / `could not locate a valid checkpoint record`

#### Symptom

On startup, Nora displays a **Nora — Database Recovery** dialog (or logs `FATAL: could not locate a valid checkpoint record` / `Error: PGlite failed to initialize properly`). On older builds, this crashed with an unhandled main-process exception dialog.

#### Cause

PostgreSQL/PGlite WAL corruption caused by unexpected shutdown, power loss, or concurrent dual-instance access to the same `nora.pglite.db` directory (now prevented by the early single-instance lock gate in `src/main/index.ts` and dev `userData` isolation to `nora-dev`).

#### Solution

1. Choose **Restore Backup** in the recovery dialog if an automatic rolling backup exists under `<userData>/db_backups/`, or **Start Fresh (Reset Database)** to archive the damaged folder (`nora.pglite.db.corrupt-<timestamp>`) and initialize a clean DB. Your music files on disk are never modified.
2. On Windows, if `fs.rename()` hits `EPERM` because a failed `PGlite.create()` left `FILE_SHARE_DELETE` handles open inside `base`/`pg_wal`, `archiveCorruptedDatabase()` automatically falls back to `fs.cp` + `fs.rm(..., { maxRetries: 5, retryDelay: 150 })`.

---

### Blank production window (`ERR_FILE_NOT_FOUND` for `renderer/index.html` or `ENOENT` for `preload/index.mjs`)

#### Symptom

Nora starts and logs database readiness, but the window stays blank. The daily log shows:

```text
Renderer failed to load: ERR_FILE_NOT_FOUND
  file:///.../resources/app.asar/out/main/renderer/index.html
Unable to load preload script:
  ...\resources\app.asar\out\main\preload\index.mjs
```

#### Cause

Dynamic `import('./main')` caused Rollup to emit `main.ts` under `out/main/chunks/`, shifting `import.meta.dirname` one directory deeper so relative `../` paths resolved into `out/main/` instead of `out/`.

#### Solution

- Keep `rollupOptions.output.chunkFileNames: '[name]-[hash].js'` in `electron.vite.config.ts` so main chunks emit flat inside `out/main/`.
- Resolve preload, renderer HTML, and worker entry paths via `src/main/utils/resolveAppPaths.ts` (`app.getAppPath()`).

---

### Production app exits silently with no new logs

#### Symptom

Launching the packaged `Nora.exe` closes immediately without showing a window or writing entries to the log file.

#### Cause

On Windows, GUI apps discard `console.error` output. If a module imported by `src/main/index.ts` throws during evaluation before Winston (`logger.ts`) loads, the error is otherwise invisible.

#### Solution

1. Check `<userData>/logs/<YYYY-MM-DD>.prod.log.txt` for a `Fatal error during main process bootstrap` entry (written directly via `fs.appendFileSync` with `APP_INFO`, error message, and stack trace).
2. `src/main/index.ts` also displays a native `dialog.showErrorBox('Nora — Startup Error', ...)` before exiting with code `1`.
3. If the error mentions `Database not initialized. Call initDatabase() first.`, a module is accessing `db.*` or `.prepare()` at module top level; wrap it with `createPreparedQuery()` from `src/main/db/prepared.ts` and verify with `npx vitest run test/src/main/db/prepared.test.ts`.
