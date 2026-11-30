# Nora Native Audio Engine (`audio-engine`)

A high-performance, cross-platform native Rust audio engine built for **Nora Music Player**. Powered by [`cpal`](https://crates.io/crates/cpal), [`symphonia`](https://crates.io/crates/symphonia), [`rubato`](https://crates.io/crates/rubato), [`souvlaki`](https://crates.io/crates/souvlaki), and [`napi-rs`](https://napi.rs/).

---

## 🎯 Overview & Motivation

Chromium's built-in HTML5 `<audio>` player presents several challenges for high-fidelity desktop music playback:

- **Codec & Format Restrictions**: Chromium lacks native support for uncompressed or proprietary containers depending on platform builds and OS codecs.
- **Sample Rate & Output Device Switching**: HTML5 Audio relies on OS-level WebAudio/WASAPI shared mode abstractions, causing potential resampler degradation or output switching dropouts.
- **Latency & Pitch Shifts**: Changing playback speed in browser engines often introduces pitch warping or buffer underruns.

To eliminate these issues, a Rust-based native audio engine was introduced. It interfaces directly with host OS audio APIs via Node-API bindings, providing robust gapless playback, custom DSP processing, OS media controls, and fine-grained hardware control directly from Nora's Electron Main process.

---

## ✨ Features

- 🎧 **Universal Format Decoding & Gapless Transitions**: Gapless decoding and standby track preloading for MP3, FLAC, WAV, OGG, AAC, M4A, Opus, and more using Symphonia + lock-free SPSC ring buffers.
- 🎚️ **10-Band Parametric Equalizer**: Real-time audio equalization across 10 ISO standard frequencies (**32Hz, 64Hz, 125Hz, 250Hz, 500Hz, 1kHz, 2kHz, 4kHz, 8kHz, 16kHz**) using Robert Bristow-Johnson (RBJ) Cookbook Peaking Biquad filters.
- ⚡ **Pitch-Preserving Speed Adjustment**: Overlap-Add (OLA) time-stretching combined with Rubato `SincFixedIn` resampling for smooth speed control (`0.25x` – `4.0x`) without pitch distortion.
- 🔊 **Smooth Volume Ramping**: Linear volume control and configurable duration ramping (ms-level) to avoid audio clicks/pops on play, pause, seek, and track transitions.
- 🎙️ **Hardware Device Selection & Hot-Plug Watcher**: Enumeration, seamless switching, and live device-change notifications across active audio output endpoints (WASAPI, CoreAudio, ALSA/PulseAudio).
- 🎛️ **OS Media Controls (`souvlaki`)**: Native Windows SMTC / macOS Now Playing / Linux MPRIS metadata, playback status, and media key event callbacks.
- 📊 **Acoustic Feature Analysis**: Offline audio feature extraction (RMS energy, crest factor, ZCR, spectral centroid, band energy ratios, BPM, pulse clarity) for Nora's recommendation engine.
- ⏱️ **Thread-Safe Position Tracking & Log Bridging**: Dedicated 100ms position ticker and `log` crate forwarding to Main's Winston logger without blocking the event loop.
- 🌉 **High-Performance Node-API (N-API) Bindings**: Zero-overhead C-ABI interface between Electron's Main process (`PlaybackService`) and the Rust engine.

---

## 🏗️ Architecture & Module Structure

```
audio-engine/
├── Cargo.toml                  # Rust crate configuration & dependencies
├── package.json                # npm workspace & N-API target settings
├── build.rs                    # napi-build build script
├── test_server.js              # Interactive Web UI test server
├── examples/
│   └── cli_player.rs           # Interactive CLI audio player example
├── tests/
│   └── audio_engine_tests.rs   # Integration tests for DSP, resampler & engine
└── src/
    ├── lib.rs                  # N-API bindings & exported JavaScript functions
    ├── engine.rs               # Main audio player engine, standby gapless slot & recovery
    ├── ring_buffer.rs          # Lock-free SPSC ring buffer for decoded audio frames
    ├── dsp.rs                  # 10-band EQ chain & biquad filter logic
    ├── resampler.rs            # Rubato resampler & Overlap-Add (OLA) time-stretcher
    ├── devices.rs              # System output audio device manager
    ├── device_watcher.rs       # Background OS audio device hot-plug watcher
    ├── media_controls.rs       # Native OS media controls (SMTC / MPRIS / Now Playing)
    ├── analysis.rs             # Acoustic feature & BPM analyzer for recommendations
    ├── ticker.rs               # Asynchronous 100ms position ticker thread
    ├── logger.rs               # Rust log bridge to Node.js callback
    └── tests.rs                # Unit tests for core engine components
```

### Module Responsibilities

| File                                                                                                                                               | Description                                                                                                                                                  |
| :------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`lib.rs`](file:///c:/Users/adsan/Documents/My%20Projects/Projects/Desktop%20App%20Development/Nora/audio-engine/src/lib.rs)                       | Defines global engine state `GLOBAL_ENGINE` wrapped in `Arc<Mutex<PlayerEngine>>` and exposes camelCase N-API functions via `#[napi]`.                       |
| [`engine.rs`](file:///c:/Users/adsan/Documents/My%20Projects/Projects/Desktop%20App%20Development/Nora/audio-engine/src/engine.rs)                 | Handles stream initialization, Symphonia probing/decoding, gapless standby preloading, `cpal` output feeding, seeking, volume ramps, and device recovery.    |
| [`ring_buffer.rs`](file:///c:/Users/adsan/Documents/My%20Projects/Projects/Desktop%20App%20Development/Nora/audio-engine/src/ring_buffer.rs)       | Lock-free single-producer single-consumer ring buffer decoupling decoder threads from real-time audio callbacks.                                             |
| [`dsp.rs`](file:///c:/Users/adsan/Documents/My%20Projects/Projects/Desktop%20App%20Development/Nora/audio-engine/src/dsp.rs)                       | Implements `BiquadFilter` and `EqChain` for 10-band equalization across **32Hz, 64Hz, 125Hz, 250Hz, 500Hz, 1kHz, 2kHz, 4kHz, 8kHz, 16kHz** (-24dB to +24dB). |
| [`resampler.rs`](file:///c:/Users/adsan/Documents/My%20Projects/Projects/Desktop%20App%20Development/Nora/audio-engine/src/resampler.rs)           | Implements `OlaStretcher` for OLA time-stretching and `SpeedResampler` wrapping Rubato's `SincFixedIn` for sample rate matching and rate adjustment.         |
| [`devices.rs`](file:///c:/Users/adsan/Documents/My%20Projects/Projects/Desktop%20App%20Development/Nora/audio-engine/src/devices.rs)               | Queries host platform audio devices via `cpal::Host` and selects target output interfaces.                                                                   |
| [`device_watcher.rs`](file:///c:/Users/adsan/Documents/My%20Projects/Projects/Desktop%20App%20Development/Nora/audio-engine/src/device_watcher.rs) | Polls/watches OS audio endpoints and notifies Main when default or available devices change.                                                                 |
| [`media_controls.rs`](file:///c:/Users/adsan/Documents/My%20Projects/Projects/Desktop%20App%20Development/Nora/audio-engine/src/media_controls.rs) | Integrates `souvlaki` for OS media key events, artwork, track metadata, and playback progress.                                                               |
| [`analysis.rs`](file:///c:/Users/adsan/Documents/My%20Projects/Projects/Desktop%20App%20Development/Nora/audio-engine/src/analysis.rs)             | Computes acoustic feature vectors and BPM asynchronously for track indexing.                                                                                 |
| [`ticker.rs`](file:///c:/Users/adsan/Documents/My%20Projects/Projects/Desktop%20App%20Development/Nora/audio-engine/src/ticker.rs)                 | Manages background thread interval polling (100ms) for position and playback status updates.                                                                 |
| [`logger.rs`](file:///c:/Users/adsan/Documents/My%20Projects/Projects/Desktop%20App%20Development/Nora/audio-engine/src/logger.rs)                 | Bridges Rust `log` records to Main via a `ThreadsafeFunction` callback.                                                                                      |

---

## 📡 JavaScript API Reference (Node-API)

The native module exports camelCase N-API functions (wrapped in Main by `src/main/core/audioEngine.ts`):

| Function                                                                                               | Parameters                                  | Return Type                   | Description                                                                     |
| :----------------------------------------------------------------------------------------------------- | :------------------------------------------ | :---------------------------- | :------------------------------------------------------------------------------ |
| `ping()`                                                                                               | None                                        | `string`                      | Returns `"pong from audio-engine"` to verify binary binding load.               |
| `engineLoad(path, options?)`                                                                           | `path: string`, `options?: LoadOptions`     | `AudioMetadata`               | Loads a track with optional `autoPlay`, `volume`, `playbackRate`, and metadata. |
| `enginePreload(path, fallbackDuration?)`                                                               | `path: string`, `fallbackDuration?: number` | `void`                        | Preloads the next track into the standby slot for gapless transitions.          |
| `enginePlay(path)`                                                                                     | `path: string`                              | `void`                        | Opens and begins playback of an audio file path.                                |
| `enginePause()`                                                                                        | None                                        | `void`                        | Pauses playback.                                                                |
| `engineResume()`                                                                                       | None                                        | `void`                        | Resumes playback from current position.                                         |
| `engineStop()`                                                                                         | None                                        | `void`                        | Stops playback and releases active stream resources.                            |
| `engineSeek(positionSecs)`                                                                             | `positionSecs: number`                      | `void`                        | Seeks playback to specified timestamp in seconds.                               |
| `engineSetVolume(volume)`                                                                              | `volume: number`                            | `void`                        | Sets linear volume level (`0.0` = mute, `1.0` = 100%).                          |
| `engineSetVolumeWithRamp(target, durationMs)`                                                          | `target: number`, `durationMs: number`      | `void`                        | Ramps volume to `target` over specified milliseconds.                           |
| `engineGetPosition()`                                                                                  | None                                        | `number`                      | Returns current playback position in seconds.                                   |
| `engineGetDuration()`                                                                                  | None                                        | `number`                      | Returns total track duration in seconds.                                        |
| `engineIsPlaying()` / `engineIsEnded()`                                                                | None                                        | `boolean`                     | Returns active playback or end-of-stream status.                                |
| `engineGetDefaultDevice()` / `engineListDevices()`                                                     | None                                        | `string \| null` / `string[]` | Queries default and available system audio output device names.                 |
| `engineSetDevice(deviceName)`                                                                          | `deviceName: string`                        | `void`                        | Switches output device to specified device name.                                |
| `engineSetPlaybackRate(rate)`                                                                          | `rate: number`                              | `void`                        | Sets playback speed (clamped between `0.25` and `4.0`).                         |
| `engineSetEqBand(frequencyHz, gainDb)`                                                                 | `frequencyHz: number`, `gainDb: number`     | `void`                        | Modifies gain for closest EQ band (`gainDb` clamped `[-24, +24]`).              |
| `engineSetEqGains(gains)`                                                                              | `gains: number[]`                           | `void`                        | Batch-updates all 10 EQ band gains.                                             |
| `engineResetEq()`                                                                                      | None                                        | `void`                        | Resets all 10 EQ bands to 0dB (flat response).                                  |
| `engineAnalyzeAudioFeatures(path)`                                                                     | `path: string`                              | `Promise<JsAudioFeatures>`    | Computes acoustic features & BPM asynchronously.                                |
| `engineInitMediaControls(hwndBuf, cb)`                                                                 | `hwndBuf: Buffer \| null`, `cb`             | `void`                        | Initializes OS media controls and registers media-key event callback.           |
| `engineUpdateMetadata(metadata)`                                                                       | `metadata: JsMediaMetadata`                 | `void`                        | Updates OS media control title, artist, album, duration, and cover.             |
| `engineSetPlaybackStatus(status, progressSecs?)`                                                       | `status: string`, `progressSecs?: number`   | `void`                        | Updates OS media control playback status and progress.                          |
| `engineOnEnded` / `engineOnTransitioned` / `engineOnTick` / `engineOnError` / `engineOnDevicesChanged` | `callback`                                  | `void`                        | Registers Main-process push callbacks from engine background threads.           |
| `engineInitLogger(callback)`                                                                           | `callback`                                  | `void`                        | Forwards Rust `log` records to Node.js.                                         |
| `engineDestroy()`                                                                                      | None                                        | `void`                        | Destroys engine instance and halts playback.                                    |

---

## 🛠️ Development & Building

### Prerequisites

- **Rust**: Edition 2021 toolchain (`rustc`, `cargo`).
- **Node.js**: v18+ with `npm`.
- **Build Tools**: Standard platform C++ build tools (MSVC on Windows, Xcode CLI Tools on macOS, `build-essential` on Linux).

### Build Commands

#### From Root Project (`Nora/`)

```bash
# Build native release binary for the current platform
npm run build:engine

# Build native debug binary
npm run build:engine:debug
```

#### From `audio-engine/` Directory

```bash
# Ensure workspace dependencies are installed
npm install

# Build release binaries into ./dist
npx --package=@napi-rs/cli napi build --platform -o dist --release

# Run Rust unit & integration tests
cargo test

# Run interactive Rust CLI player
cargo run --example cli_player -- "path/to/song.mp3"

# Start web-based interactive test server (HTTP localhost:3333)
npm run test:ui
```

> [!TIP]
> If you encounter `npm error code ENOVERSIONS` / `No versions available for napi`, ensure workspace dependencies are installed via `npm install -w audio-engine`. See [Troubleshooting Guide](../docs/TROUBLESHOOTING.md) for details.

---

## 🌐 Target Support Matrix

Configured targets in [`package.json`](file:///c:/Users/adsan/Documents/My%20Projects/Projects/Desktop%20App%20Development/Nora/audio-engine/package.json):

- `x86_64-pc-windows-msvc` (Windows 64-bit)
- `aarch64-pc-windows-msvc` (Windows ARM64)
- `x86_64-apple-darwin` (macOS Intel)
- `aarch64-apple-darwin` (macOS Apple Silicon)
- `x86_64-unknown-linux-gnu` (Linux x64)
