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

[Download](https://github.com/Sandakan/Nora/releases/latest) • [Features](#features) • [Performance](docs/PERFORMANCE.md) • [Build Guide](#build-from-source) • [Changelog](/CHANGELOG.md) • [Discord](https://discord.gg/c5rGKnBs4y)

</div>

---

## Why Nora?

Nora reimagines desktop music playback with thoughtful design and powerful features. Built to overcome the limitations of default music apps, it provides an intuitive and beautiful experience that puts your music front and center.

![Nora Banner Artwork](/resources/other/artwork%200.webp)

## Features

**Library Management**

- [x] Organize songs, artists, albums, folders, and playlists with ease
- [x] Fast startup folder scanning, live directory watching, and PGlite-backed storage
- [x] Advanced search with smart song filters
- [x] Edit song metadata and album art easily and conveniently

**Listening Experience**

- [x] High-fidelity native Rust audio engine (`audio-engine`) with smooth volume ramping, gapless playback, and hardware device switching
- [x] 10-band parametric equalizer with preset management and pitch-preserving playback speed control (0.25x–4.0x)
- [x] Sing along with synced and word-level karaoke lyrics + built-in lyrics editor
- [x] Discord Rich Presence integration
- [x] Mini-player mode, system tray / hide-on-close support, and OS media controls integration

**Personalization & Updates**

- [x] Keep favorite songs and artists close to you
- [x] Read your favorite artist's biography
- [x] Create playlists that meet your needs
- [x] Personalized music recommendations, song radio, and Smart Auto-Play
- [x] Built-in background update checker with in-app notifications and changelog viewer

**Customization**

- [x] Switch between Light and Dark themes, plus dynamic artwork-based themes and configurable UI zoom

![Latest Version Artwork](/resources/other/release%20artworks/whats-new-v3.1.0-stable.webp)

Check out the [changelog](/CHANGELOG.md) to see what's new in the latest release.

## Performance

Nora uses a configurable worker pool, content-addressed artwork deduplication, micro-batched PGlite commits, and off-thread Rust acoustic indexing to keep imports fast and playback responsive (up to **4.32× faster** cold-cache and **7.72× faster** warm-cache imports).

See [Performance & Benchmarking](docs/PERFORMANCE.md) for benchmark results, architecture details, and instructions for running the folder-import benchmark locally.

## Download

Go to the **[Releases page](https://github.com/Sandakan/Nora/releases) > Assets > Choose your platform** or [download the latest version directly](https://github.com/Sandakan/Nora/releases/latest).

> [!NOTE]
> **macOS Unsigned Builds:** Nora's macOS builds are currently not notarized with an Apple Developer certificate. Gatekeeper may block the app or show _"Nora is damaged and can't be opened"_ after moving it to `/Applications`. Remove the quarantine extended attribute before launching:
>
> ```bash
> xattr -cr /Applications/Nora.app
> ```

## Gallery

![Support for Online and Offline Lyrics](/resources/other/artwork%201.webp)

![Switch between Dark and Light Modes](/resources/other/artwork%202.webp)

![Organize your music library with ease](/resources/other/artwork%203.webp)

![See how your favorite artists appear on songs and albums](/resources/other/artwork%204.webp)

![Keep your favorites closer to you](/resources/other/artwork%205.webp)

![Search through your music library easily and efficiently](/resources/other/artwork%206.webp)

![Edit song metadata and organize your library](/resources/other/artwork%207.webp)

![Listen with the mini player](/resources/other/artwork%208.webp)

## What People Say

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

## Build From Source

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

To benchmark Nora's folder-import and indexing pipeline locally, see [Performance & Benchmarking](docs/PERFORMANCE.md#folder-import-benchmark).

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=Sandakan/Nora&type=Date)](https://star-history.com/#Sandakan/Nora&Date)

## Feedback & Contributing

Have feedback, bug reports, or feature requests? Reach out through:

- [Discord Server](https://discord.gg/c5rGKnBs4y)
- [Email](mailto:sandakannipunajith@gmail.com)
- [GitHub Issues](https://github.com/Sandakan/Nora/issues)

### Localization

Want to help translate Nora into your language? Join the [Nora Crowdin project](https://crowdin.com/project/nora) to translate and review strings directly in the browser — see the [Localization Guide](docs/LOCALIZATION.md) for details, translation rules, and how ready languages are enabled in the app.

For maintainers syncing with Crowdin:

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
