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
