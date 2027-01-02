# Performance & Benchmarking

Nora's ingestion pipeline offloads tag parsing, WebP artwork encoding, and color palette extraction to a configurable `node:worker_threads` pool (default **4 workers**, adjustable up to your PC's thread count in **Settings → Performance**), paired with content-addressed artwork deduplication and micro-batched PGlite commits. Acoustic feature extraction runs off-thread in native Rust (`tokio::task::spawn_blocking`) with both a gentle background mode and an on-demand **Index quickly** boost mode.

## Benchmark Results

| Pipeline Stage                 |                 Before (Sequential) |   After — Cold Covers (6w Prod) |                       After — Warm Covers (6w Prod) |
| :----------------------------- | ----------------------------------: | ------------------------------: | --------------------------------------------------: |
| **Song Parsing & Artwork**     |           `63.44s` (`34.8 songs/s`) |   **`22.52s`** (`97.9 songs/s`) |                       **`6.01s`** (`366.9 songs/s`) |
| **Palette Generation**         |                            `33.89s` | **`0.03s`** _(fused in-memory)_ |                   **`6.60s`** _(parallel fallback)_ |
| **Combined Import + Palettes** |                            `97.33s` |   **`22.55s` (`4.32×` faster)** |                       **`12.61s` (`7.72×` faster)** |
| **Acoustic Feature Indexing**  | `54.95s` _(1t bench / ~10m gentle)_ |                               — | **`13.75s`** _(**`4.00×`** vs 1t, `157.3 songs/s`)_ |

- **Parallel Worker Pool:** Keeps the main thread and playback responsive during massive imports; idle workers shut down automatically after 20 seconds.
- **Content-Addressed Artwork Deduplication:** Tracks sharing identical embedded covers (`<sha256-16>.webp`) reuse the same files, database rows, and palettes, with reference-checked cleanup on deletion or cover edits.
- **Micro-Batched PGlite Commits:** Commits songs in batches of 25 with a staged transactional cache and single-query path pre-filtering, cutting ~2,205 individual transactions down to ~90.
- **Dual-Speed Feature Indexing:** Gentle background mode (`1` song, `100 ms` yield) stays invisible during playback; **Index quickly** saturates Rust Tokio threads matching your configured worker count with `0 ms` wait time.

<sub>Measured on 2,206 songs (`D:\Music`), AMD Ryzen 5 7600X (6c / 12t), 31.38 GB RAM, Windows x64. **Cold covers** = first-time import with an empty `song_covers/` cache (every unique cover is encoded and paletted inline). **Warm covers** = re-import into a fresh database where the content-addressed WebP files already exist in `song_covers/`, skipping image encoding and running parallel fallback palette generation afterward.</sub>

## Folder-Import Benchmark

Measure Nora's real folder-scanning, parsing, artwork storage, palette generation, and audio feature indexing pipeline against a local music directory in an isolated temporary `userData` folder:

```powershell
# PowerShell
$env:BENCHMARK_SONGS_DIR="C:\path\to\your\music"
npm run benchmark -- "effort 0"
```

```bash
# macOS / Linux
BENCHMARK_SONGS_DIR="/path/to/your/music" npm run benchmark -- "effort 0"
```

Descriptions can be passed as a positional argument (`npm run benchmark -- "my label"`), with `--desc`, `--description`, or `-d`, or via the `BENCHMARK_DESCRIPTION` env var (in shell or `.env`). Precedence is CLI argument > `BENCHMARK_DESCRIPTION` > automatic continuation from the previous run for the same folder (appending `(run-N)`, or defaulting to `run-1` / `run-2` when no description has been set yet).

### Optional Environment Variables

- `BENCHMARK_DESCRIPTION` — label saved in the JSON report and shown in the summary/comparison output
- `BENCHMARK_KEEP_DATA=true` — keep the temporary `userData` folder (`nora.pglite.db`, `song_covers/`, `logs/`) after the run
- `BENCHMARK_SKIP_FEATURES=true` — skip Stage 4 acoustic feature indexing
- `BENCHMARK_OUTPUT_PATH` — additionally write the JSON report to a custom path
- `NORA_PARSE_WORKERS` — override the `node:worker_threads` pool size for parsing benchmarks (default: `min(4, max(2, cores - 2))`)

JSON reports are saved under `test/benchmarks/reports/` (gitignored) and each run compares its results against the latest prior report for the same folder.
