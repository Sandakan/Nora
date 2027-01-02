<div align="center">

<img src="resources/other/nora_logo_banner.webp" alt="Nora Logo">

# Nora Player

### An elegant music player for the modern desktop

Built with Electron, React, Rust (`audio-engine`), and PGlite • Inspired by [Oto Music](https://play.google.com/store/apps/details?id=com.piyush.music&gl=us)

![GitHub all releases](https://img.shields.io/github/downloads/Sandakan/Nora/total?label=all%20time%20downloads&style=for-the-badge)
![GitHub release (latest by date)](https://img.shields.io/github/downloads/Sandakan/Nora/latest/total?style=for-the-badge)
![GitHub package.json version](https://img.shields.io/github/package-json/v/Sandakan/Nora?color=blue&label=latest%20version&style=for-the-badge)

[![GitHub license](https://img.shields.io/github/license/Sandakan/Nora?style=for-the-badge)](https://github.com/Sandakan/Nora/blob/master/LICENSE)
[![GitHub issues](https://img.shields.io/github/issues/Sandakan/Nora?style=for-the-badge)](https://github.com/Sandakan/Nora/issues)
![GitHub Workflow Status](https://img.shields.io/github/actions/workflow/status/Sandakan/Nora/build.yml?branch=master&style=for-the-badge)

[![Crowdin](https://badges.crowdin.net/nora/localized.svg)](https://crowdin.com/project/nora)

[Download](https://github.com/Sandakan/Nora/releases/latest) • [Features](#-features) • [Performance](#-performance) • [Build Guide](#-build-from-source) • [Changelog](/CHANGELOG.md) • [Discord](https://discord.gg/c5rGKnBs4y)

</div>

---

## 🎯 Why Nora?

Nora reimagines desktop music playback with thoughtful design and powerful features. Built to overcome the limitations of default music apps, it provides an intuitive and beautiful experience that puts your music front and center.

![Nora Banner Artwork](/resources/other/artwork%200.webp)

## ✨ Features

**Library Management**

- ✅ Organize songs, artists, albums, folders, and playlists with ease
- ✅ Fast startup folder scanning, live directory watching, and PGlite-backed storage
- ✅ Advanced search with smart song filters
- ✅ Edit song metadata and album art easily and conveniently[^3]

**Listening Experience**

- ✅ High-fidelity native Rust audio engine (`audio-engine`) with smooth volume ramping, gapless playback, and hardware device switching
- ✅ 10-band parametric equalizer with preset management and pitch-preserving playback speed control (0.25x–4.0x)
- ✅ Sing along with synced and word-level karaoke lyrics[^1] + built-in lyrics editor
- ✅ Discord Rich Presence integration
- ✅ Mini-player mode, system tray / hide-on-close support, and OS media controls integration

**Personalization & Updates**

- ✅ Keep favorite songs and artists close to you
- ✅ Read your favorite artist's biography
- ✅ Create playlists that meet your needs
- ✅ Personalized music recommendations, song radio, and Smart Auto-Play[^2]
- ✅ Built-in background update checker with in-app notifications and changelog viewer

**Customization**

- ✅ Switch between Light and Dark themes, plus dynamic artwork-based themes and configurable UI zoom

![Latest Version Artwork](/resources/other/release%20artworks/whats-new-v3.1.0-stable.webp)

Check out the [changelog](/CHANGELOG.md) to see what's new in the latest release.

## ⚡ Performance

Nora's ingestion pipeline offloads tag parsing, WebP artwork encoding, and color palette extraction to a configurable `node:worker_threads` pool (default **4 workers**, adjustable up to your PC's thread count in **Settings → Performance**), paired with content-addressed artwork deduplication and micro-batched PGlite commits. Acoustic feature extraction runs off-thread in native Rust (`tokio::task::spawn_blocking`) with both a gentle background mode and an on-demand **Index quickly** boost mode.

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

## 📥 Download

Go to the **[Releases page](https://github.com/Sandakan/Nora/releases) > Assets > Choose your platform** or [download the latest version directly](https://github.com/Sandakan/Nora/releases/latest).

> [!NOTE]
> **macOS Unsigned Builds:** Nora's macOS builds are currently not notarized with an Apple Developer certificate. Gatekeeper may block the app or show _"Nora is damaged and can't be opened"_ after moving it to `/Applications`. Remove the quarantine extended attribute before launching:
>
> ```bash
> xattr -cr /Applications/Nora.app
> ```

## 📸 Gallery

![Support for Online and Offline Lyrics](/resources/other/artwork%201.webp)

![Switch between Dark and Light Modes](/resources/other/artwork%202.webp)

![Organize your music library with ease](/resources/other/artwork%203.webp)

![See how your favorite artists appear on songs and albums](/resources/other/artwork%204.webp)

![Keep your favorites closer to you](/resources/other/artwork%205.webp)

![Search through your music library easily and efficiently](/resources/other/artwork%206.webp)

![Edit song metadata and organize your library](/resources/other/artwork%207.webp)

![Listen with the mini player](/resources/other/artwork%208.webp)

## 💬 What People Say

<div align="center">

> _"A sleek music player with a modern design, this solution seeks to provide users with a seamless experience when it comes to listening to their favorite local tunes."_  
> — Robert Condorache, [Softpedia](https://www.softpedia.com/get/Multimedia/Audio/Audio-Players/Oto-Music-for-Desktop.shtml)

---

> _"The application interface adopts rounded corners in a large area, the fonts and icons are round and cute, and the visual effect is very comfortable."_  
> — [Apps Worth Watching in the Near Future • SSPAI](https://sspai.com/post/78669)

---

> _"Just found the most beautiful music player for Windows: Nora"_  
> — [r/windowsapps • Reddit](https://www.reddit.com/r/windowsapps/comments/11xgg99/just_found_the_most_beautiful_music_player_for/)

</div>

## 🛠 Build From Source

### Prerequisites

- **Node.js** (LTS recommended) and **npm**
- **Rust toolchain** (`rustup` / `cargo`) to compile the native `audio-engine`

### Steps

Clone the repository

```bash
git clone https://github.com/Sandakan/Nora
```

Navigate to project folder

```bash
cd Nora
```

Install dependencies

```bash
npm install
```

Build native audio engine

```bash
npm run build:engine
```

Launch in development mode (builds debug audio engine + starts Electron & Vite)

```bash
npm run dev
```

Or build for production

```bash
npm run build
```

> [!TIP]
> If you encounter issues (such as `Error: Electron uninstall` or audio engine build errors), check out the [Troubleshooting Guide](docs/TROUBLESHOOTING.md).

### Folder-Import Benchmark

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

Optional environment variables:

- `BENCHMARK_DESCRIPTION` — label saved in the JSON report and shown in the summary/comparison output
- `BENCHMARK_KEEP_DATA=true` — keep the temporary `userData` folder (`nora.pglite.db`, `song_covers/`, `logs/`) after the run
- `BENCHMARK_SKIP_FEATURES=true` — skip Stage 4 acoustic feature indexing
- `BENCHMARK_OUTPUT_PATH` — additionally write the JSON report to a custom path
- `NORA_PARSE_WORKERS` — override the `node:worker_threads` pool size for parsing benchmarks (default: `min(4, max(2, cores - 2))`)

JSON reports are saved under `test/benchmarks/reports/` (gitignored) and each run compares its results against the latest prior report for the same folder.

## 📊 Star History

[![Star History Chart](https://api.star-history.com/svg?repos=Sandakan/Nora&type=Date)](https://star-history.com/#Sandakan/Nora&Date)

## 🤝 Feedback & Contributing

Have feedback, bug reports, or feature requests? Reach out through:

- [Discord Server](https://discord.gg/c5rGKnBs4y)
- [Email](mailto:sandakannipunajith@gmail.com)
- [GitHub Issues](https://github.com/Sandakan/Nora/issues)

### Localization

Want to help translate Nora into your language?

1. **Translate on Crowdin (recommended):** Join the [Nora Crowdin project](https://crowdin.com/project/nora) to translate and review strings directly in the browser.
2. **Or submit a pull request:**
   - Locale files live under `src/renderer/src/assets/locales/<locale>/<locale>.json` using BCP-47 / Crowdin codes matching `crowdin.yml` (e.g., `pt-BR/pt-BR.json`, `zh-CN/zh-CN.json`, `de/de.json`).
   - Keep `{{variable}}`, `$t(...)`, and React tag placeholders (`<Hyperlink>`, `<span/>`, etc.) identical to `src/renderer/src/assets/locales/en/en.json`.
   - When adding a new language, register it in `src/renderer/src/i18n.ts` (`supportedLanguageCodes`, `lazyLocaleLoaders`, and `supportedLanguagesDropdownOptions`) and add coverage in `test/src/renderer/src/i18n.test.ts`.
3. **Syncing with Crowdin (maintainers):**
   - Automated sync runs via `.github/workflows/crowdin.yml` (requires `CROWDIN_PROJECT_ID` and `CROWDIN_PERSONAL_TOKEN` repository secrets and **Allow GitHub Actions to create and approve pull requests** enabled in repository settings).
   - Manual sync via Crowdin CLI:
     ```bash
     crowdin upload sources
     crowdin upload translations -l <locale>
     crowdin download
     ```

---

<div align="center">

Made with ❤️ by Sandakan Nipunajith  
Love, Sri Lanka

_All songs, artists, albums, and cover art used in demonstrations are property of their respective owners and used for illustrative purposes only. All copyrights are respected._

</div>

---

[^1]: Song lyrics use the [SongLyrics](https://www.npmjs.com/package/songlyrics) package and an implementation from the [MxLRC](https://github.com/fashni/MxLRC) package.

[^2]: Personalized shuffles and playlists are generated by analyzing listening patterns and play counts.

[^3]: Currently, the app only supports editing MP3 files due to dependency limitations.
