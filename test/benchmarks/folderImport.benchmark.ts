import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { afterAll, describe, expect, test } from 'vitest';

import { getBenchmarkState } from './benchmarkState';
import {
  type BenchmarkReport,
  captureMemorySnapshot,
  computeTimingStats,
  getEnvironmentInfo,
  loadPreviousReport,
  type MemorySnapshot,
  printBenchmarkSummary,
  resolveBenchmarkConfig,
  resolveNextDescription,
  saveBenchmarkReport
} from './benchmarkUtils';

const REPORTS_DIR = path.resolve(process.cwd(), 'test', 'benchmarks', 'reports');
const SLOWEST_SONGS_LIMIT = 5;

const countFoldersInStructure = (structure: FolderStructure): number =>
  1 +
  structure.subFolders.reduce(
    (sum, subStructure) => sum + countFoldersInStructure(subStructure),
    0
  );

const countArtworkFilesOnDisk = async (artworksDir: string): Promise<number> => {
  if (!fsSync.existsSync(artworksDir)) return 0;
  const entries = await fs.readdir(artworksDir, { withFileTypes: true });
  return entries.filter((entry) => entry.isFile() && entry.name.endsWith('.webp')).length;
};

describe('Manual Folder Import Benchmark', () => {
  const state = getBenchmarkState();

  let keepData = false;
  let closeDb: (() => Promise<void>) | undefined;
  let stopWatchers: (() => Promise<void>) | undefined;

  afterAll(async () => {
    if (stopWatchers) {
      await stopWatchers().catch((err) => {
        console.warn('Warning: failed to stop folder watchers during teardown:', err);
      });
    }

    if (closeDb) {
      await closeDb().catch((err) => {
        console.warn('Warning: failed to close PGlite instance during teardown:', err);
      });
    }

    if (!keepData && fsSync.existsSync(state.tempUserDataDir)) {
      // Allow lingering Winston/Sharp file handles on Windows a brief moment to release.
      await fs
        .rm(state.tempUserDataDir, {
          recursive: true,
          force: true,
          maxRetries: 5,
          retryDelay: 200
        })
        .catch((err) => {
          console.warn(
            `Warning: could not fully clean temp userData directory (${state.tempUserDataDir}):`,
            err
          );
        });
    } else if (keepData) {
      console.log(`Kept benchmark userData directory: ${state.tempUserDataDir}`);
    }
  });

  test('benchmarks folder import pipeline for BENCHMARK_SONGS_DIR', async () => {
    const config = resolveBenchmarkConfig();
    keepData = config.keepData;
    const memoryCheckpoints: MemorySnapshot[] = [captureMemorySnapshot('baseline')];
    const benchmarkStart = performance.now();

    // Stage 0: Database initialization (PGlite + Drizzle migrations + seed)
    const dbInitStart = performance.now();
    const { db, initDatabase, closeDatabaseInstance } = await import('@main/db/db');
    await initDatabase();
    closeDb = closeDatabaseInstance;
    const dbInitMs = Number((performance.now() - dbInitStart).toFixed(2));
    memoryCheckpoints.push(captureMemorySnapshot('after-db-init'));

    const [
      { generateFolderStructure },
      { default: addMusicFromFolderStructures },
      { generatePalettes },
      { indexSongAudioFeatures },
      { getAudioEngine },
      { stopAllFolderWatchers },
      { DEFAULT_ARTWORK_SAVE_LOCATION },
      schema
    ] = await Promise.all([
      import('@main/core/getFolderStructures'),
      import('@main/core/addMusicFolder'),
      import('@main/other/generatePalette'),
      import('@main/recommendations/featureIndexer'),
      import('@main/core/audioEngine'),
      import('@main/fs/folderWatcherManager'),
      import('@main/filesystem'),
      import('@main/db/schema')
    ]);
    stopWatchers = stopAllFolderWatchers;

    // Stage 1: Folder structure discovery
    const scanStart = performance.now();
    const folderStructure = await generateFolderStructure(config.songsDir);
    const folderScanMs = Number((performance.now() - scanStart).toFixed(2));
    memoryCheckpoints.push(captureMemorySnapshot('after-folder-scan'));

    if (!folderStructure) {
      throw new Error(`Failed to generate folder structure for: ${config.songsDir}`);
    }

    const discoveredFolders = countFoldersInStructure(folderStructure);
    const discoveredSongs = folderStructure.noOfSongs ?? 0;
    expect(discoveredSongs, `No supported audio files found in ${config.songsDir}`).toBeGreaterThan(
      0
    );

    // Stage 2: Core folder import & song parsing
    const perSongEntries: Array<{ index: number; songPath: string; durationMs: number }> = [];
    const parseFailures: Array<{ name: string; path: string }> = [];

    state.suppressAutoGeneratePalettes = true;
    state.suppressBackgroundFeatureIndexing = true;
    state.onSongParsed = (songPath, durationMs) => {
      perSongEntries.push({
        index: perSongEntries.length,
        songPath,
        durationMs: Number(durationMs.toFixed(2))
      });
    };
    state.onRendererMessage = (props) => {
      if (props.messageCode === 'PARSE_FAILED' && props.data) {
        const payload = props.data as { name?: string; path?: string };
        parseFailures.push({
          name: payload.name ?? path.basename(payload.path ?? 'unknown'),
          path: payload.path ?? 'unknown'
        });
      }
    };

    const importStart = performance.now();
    await addMusicFromFolderStructures([folderStructure]);
    const folderImportMs = Number((performance.now() - importStart).toFixed(2));
    state.onSongParsed = undefined;
    state.onRendererMessage = undefined;
    memoryCheckpoints.push(captureMemorySnapshot('after-folder-import'));

    // Stage 3: Explicit palette generation
    state.suppressAutoGeneratePalettes = false;
    const paletteStart = performance.now();
    await generatePalettes();
    const paletteGenerationMs = Number((performance.now() - paletteStart).toFixed(2));
    state.suppressAutoGeneratePalettes = true;
    memoryCheckpoints.push(captureMemorySnapshot('after-palettes'));

    // Stage 4: Optional acoustic feature indexing via native audio-engine
    let featureIndexingMs: number | null = null;
    let featureIndexingStatus: 'completed' | 'skipped' = 'skipped';
    let featureIndexingSkipReason: string | undefined;
    const featureDurationsMs: number[] = [];

    if (config.skipFeatures) {
      featureIndexingSkipReason = 'BENCHMARK_SKIP_FEATURES=true';
    } else {
      let hasFeatureAnalyzer = false;
      try {
        const engine = getAudioEngine();
        hasFeatureAnalyzer = typeof engine.engineAnalyzeAudioFeatures === 'function';
      } catch {
        hasFeatureAnalyzer = false;
      }

      if (!hasFeatureAnalyzer) {
        featureIndexingSkipReason = 'native audio-engine binary unavailable';
      } else {
        state.suppressBackgroundFeatureIndexing = false;
        const parsedSongs = await db
          .select({ id: schema.songs.id, path: schema.songs.path })
          .from(schema.songs);

        const featureStart = performance.now();
        for (const song of parsedSongs) {
          const singleStart = performance.now();
          await indexSongAudioFeatures(song.id, song.path);
          featureDurationsMs.push(performance.now() - singleStart);
        }
        featureIndexingMs = Number((performance.now() - featureStart).toFixed(2));
        featureIndexingStatus = 'completed';
        state.suppressBackgroundFeatureIndexing = true;
        memoryCheckpoints.push(captureMemorySnapshot('after-features'));
      }
    }

    const totalBenchmarkMs = Number((performance.now() - benchmarkStart).toFixed(2));

    // Audit DB row counts and generated artwork files
    const countRows = async (table: PgTable) => {
      const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(table);
      return row?.count ?? 0;
    };

    const [
      foldersCount,
      songsCount,
      albumsCount,
      artistsCount,
      genresCount,
      artworksCount,
      palettesCount,
      audioFeaturesCount,
      unparsableSongsCount,
      artworkFilesOnDisk
    ] = await Promise.all([
      countRows(schema.musicFolders),
      countRows(schema.songs),
      countRows(schema.albums),
      countRows(schema.artists),
      countRows(schema.genres),
      countRows(schema.artworks),
      countRows(schema.palettes),
      countRows(schema.songAudioFeatures),
      countRows(schema.unparsableSongs),
      countArtworkFilesOnDisk(DEFAULT_ARTWORK_SAVE_LOCATION)
    ]);

    const perSongStats = computeTimingStats(perSongEntries.map((entry) => entry.durationMs));
    const featurePerSongStats =
      featureIndexingStatus === 'completed' ? computeTimingStats(featureDurationsMs) : null;

    const songsPerSec =
      folderImportMs > 0 ? Number(((perSongEntries.length * 1000) / folderImportMs).toFixed(2)) : 0;
    const msPerSong =
      perSongEntries.length > 0 ? Number((folderImportMs / perSongEntries.length).toFixed(2)) : 0;
    const featureSongsPerSec =
      featureIndexingMs !== null && featureIndexingMs > 0
        ? Number(((featureDurationsMs.length * 1000) / featureIndexingMs).toFixed(2))
        : null;

    const slowestSongs = [...perSongEntries]
      .sort((a, b) => b.durationMs - a.durationMs)
      .slice(0, SLOWEST_SONGS_LIMIT);

    const peakRssMB = Math.max(...memoryCheckpoints.map((checkpoint) => checkpoint.rssMB));

    const previousReport = await loadPreviousReport(REPORTS_DIR, config.normalizedSongsDir);
    const description = resolveNextDescription(
      config.description,
      previousReport?.report.description
    );

    const report: BenchmarkReport = {
      version: 1,
      timestamp: new Date().toISOString(),
      description,
      songsDir: config.songsDir,
      normalizedSongsDir: config.normalizedSongsDir,
      environment: getEnvironmentInfo(),
      stages: {
        dbInitMs,
        folderScanMs,
        folderImportMs,
        paletteGenerationMs,
        featureIndexingMs,
        featureIndexingStatus,
        featureIndexingSkipReason,
        totalBenchmarkMs
      },
      throughput: {
        songsPerSec,
        msPerSong,
        featureSongsPerSec
      },
      perSongStats,
      featurePerSongStats,
      slowestSongs,
      parseFailures,
      counts: {
        discoveredFolders,
        discoveredSongs,
        folders: foldersCount,
        songs: songsCount,
        albums: albumsCount,
        artists: artistsCount,
        genres: genresCount,
        artworks: artworksCount,
        palettes: palettesCount,
        audioFeatures: audioFeaturesCount,
        unparsableSongs: unparsableSongsCount,
        artworkFilesOnDisk
      },
      memoryCheckpoints,
      peakRssMB
    };

    const savedPath = await saveBenchmarkReport(report, REPORTS_DIR, config.customOutputPath);
    printBenchmarkSummary(report, savedPath, previousReport);

    expect(songsCount + unparsableSongsCount).toBeGreaterThan(0);
  });
});
