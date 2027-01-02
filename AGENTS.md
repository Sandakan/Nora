# Repository Operating Guidelines

## NPM Workspaces & Native Dependencies

- **Workspace Dependencies**: When building sub-packages or workspaces (such as `audio-engine`), ensure workspace dependencies are installed (`npm install -w <workspace>` or `npm install`). Never assume sub-package devDependencies are hoisted unless verified.
- **Scoped CLI Binaries with `npx`**: When invoking tools where the executable name differs from the package name (e.g., `@napi-rs/cli` providing the `napi` binary), always specify `--package=<pkg>` (e.g. `npx --package=@napi-rs/cli napi ...`). Never use bare `npx <cmd>` if `<cmd>` does not match the package name, as npm will attempt to fetch an invalid/unrelated package from the registry upon local cache misses.
- **Native Audio Engine Builds**:
  - Release build: `npm run build:engine` (produces `audio-engine/dist/audio-engine.<platform>.node`)
  - Debug build: `npm run build:engine:debug`
  - Unit/integration tests: `cd audio-engine && cargo test`

## Drizzle Migration File Discipline

- **Descriptive Migration Names**: Always pass `--name=<descriptive_snake_case>` when running `drizzle-kit generate` (e.g., `npx drizzle-kit generate --name=add_unparsable_songs_table`). Never leave Drizzle's default random two-word names (such as `little_klaw`) in `resources/drizzle/`.
- **Naming Convention**: Use clear action-oriented `snake_case` names matching existing migrations (e.g., `add_<table>`, `add_<column>_to_<table>`, `remove_<feature>`).
- **Never Edit Applied Migrations**: Do not modify or delete previously released migration folders under `resources/drizzle/`; always generate a new forward migration for schema changes.

## Electron Main-Process Entry Gate & Path Resolution

- **Keep `src/main/index.ts` Dependency-Free**: Only import Node built-ins (`fs`, `path`, `os`), `electron`, and zero-app-dependency helpers (like `src/main/utils/getAppInfo.ts`). Never statically import `logger.ts` (`winston`), `db.ts`, `main.ts`, or `package.json` in `index.ts` — ESM hoisting evaluates them before dev `userData` isolation (`nora-dev`) and `app.requestSingleInstanceLock()`.
- **Fail Loudly in Entry Gate**: Exit duplicate instances immediately with `app.exit(0)` (never `app.quit()`, which lets initialization continue). Unexpected bootstrap errors in `index.ts` must write to the daily log file via `fs.appendFileSync` and show `dialog.showErrorBox` before `app.exit(1)`.
- **Startup Ordering**: Run `app.whenReady()` and `initializeDatabaseWithRecovery()` concurrently via `Promise.all` before dynamically importing `./main`. Inside `recovery.ts`, `await app.whenReady()` before opening any native dialog. Log `Starting up Nora` (with `getAppInfo()`) before `initDatabase()`.
- **No Fragile Chunk-Relative Paths**: Keep `rollupOptions.output.chunkFileNames: '[name]-[hash].js'` in `electron.vite.config.ts` so main chunks emit flat inside `out/main/`, and always resolve `preload`, `renderer/index.html`, and worker entry paths via `src/main/utils/resolveAppPaths.ts` (`app.getAppPath()`).

## PGlite Lifecycle, Prepared Queries & Windows Recovery

- **No Top-Level `db` Access**: Never call `db.*` or `.prepare()` at module scope. All fixed-shape prepared queries in `src/main/db/queries/` must use `createPreparedQuery(factory)` from `src/main/db/prepared.ts` (lazy, invalidated by `databaseGeneration`, and guarded with `Object.hasOwn` for partial Vitest mocks).
- **Transaction Compatibility & `$count`**: When a query accepts `trx = db`, share one builder helper and use the prepared path only when `trx === db`. Drizzle `1.0.0-rc.6`'s `db.$count()` does not support `.prepare()`; use `select({ count: count() })` instead.
- **Module-Load Guard**: `test/src/main/db/prepared.test.ts` imports every file in `src/main/db/queries/` before `initDatabase()` runs. Keep that test passing whenever adding query modules.
- **Windows Directory Move Fallback**: When archiving or deleting a PGlite data directory after a failed `PGlite.create()`, PGlite may leave `FILE_SHARE_DELETE` handles open inside `base`/`pg_wal`. Always handle `EPERM`/`EBUSY`/`EXDEV` on `fs.rename()` by falling back to `fs.cp` + `fs.rm(..., { recursive: true, force: true, maxRetries: 5, retryDelay: 150 })` (see `archiveCorruptedDatabase()` in `src/main/db/backup.ts`).

## Agent Skills Tracking

- **Custom vs. Third-Party Skills**: Keep only Nora's custom repository skills tracked in git under `.agents/skills/`. Third-party skills recorded in `skills-lock.json` are explicitly listed in `.gitignore` and should not be committed.
- **Restoring Skills**: Run `npx skills install` to restore all locked third-party skills locally. When adding a new third-party skill, add its `.agents/skills/<name>/` path to `.gitignore` and keep `skills-lock.json` updated.
