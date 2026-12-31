import audioEngine, { type JsAudioFeatures } from '@main/core/audioEngine';
import { db } from '@main/db/db';
import { artists, artistsSongs, songAudioFeatures, songs } from '@main/db/schema';
import {
  removeDefaultAppProtocolFromFilePath,
  resolveSongFilePath
} from '@main/fs/resolveFilePaths';
import logger from '@main/logger';
import { sendMessageToRenderer } from '@main/main';
import { getEffectivePoolSize } from '@main/workers/songParseWorkerPool';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { BrowserWindow } from 'electron';

export const CURRENT_FEATURE_VERSION = 1;

export interface VectorMetaInputs {
  bpm?: number | null;
  replayGainTrackGain?: number | null;
  durationSecs: number;
  year?: number | null;
  globalListeners?: number | null;
}

/**
 * Normalizes acoustic DSP features and library metadata into a 14-dimensional cube vector. Each
 * dimension is mapped and clamped to [0.0, 1.0].
 */
export const build14DVector = (dsp: JsAudioFeatures, meta: VectorMetaInputs): string => {
  const clamp = (val: number, min = 0.0, max = 1.0) => Math.min(max, Math.max(min, val));

  const dim1_rms = clamp(dsp.rmsEnergy);
  const dim2_crest = clamp(dsp.crestFactor / 20.0);
  const dim3_zcr = clamp(dsp.zeroCrossingRate);
  const dim4_centroid = clamp((dsp.spectralCentroid - 20.0) / 10000.0);
  const dim5_low = clamp(dsp.lowEnergyRatio);
  const dim6_mid = clamp(dsp.midEnergyRatio);
  const dim7_high = clamp(dsp.highEnergyRatio);
  const dim8_est_bpm = clamp((dsp.estimatedBpm - 60.0) / 140.0);
  const dim9_pulse = clamp(dsp.pulseClarity);

  const effectiveBpm = meta.bpm && meta.bpm > 0 ? meta.bpm : dsp.estimatedBpm;
  const dim10_bpm = clamp((effectiveBpm - 60.0) / 140.0);

  const dim11_replaygain =
    meta.replayGainTrackGain !== null && meta.replayGainTrackGain !== undefined
      ? clamp((meta.replayGainTrackGain + 15.0) / 30.0)
      : 0.5;

  const dim12_duration = clamp(meta.durationSecs / 600.0);
  const dim13_year = meta.year && meta.year > 0 ? clamp((meta.year - 1950.0) / 75.0) : 0.5;

  const listeners = meta.globalListeners ?? 0;
  const dim14_popularity =
    listeners > 0 ? clamp(Math.log10(listeners + 1) / Math.log10(100_000 + 1)) : 0;

  const dims = [
    dim1_rms,
    dim2_crest,
    dim3_zcr,
    dim4_centroid,
    dim5_low,
    dim6_mid,
    dim7_high,
    dim8_est_bpm,
    dim9_pulse,
    dim10_bpm,
    dim11_replaygain,
    dim12_duration,
    dim13_year,
    dim14_popularity
  ];

  return `(${dims.map((d) => Number(d.toFixed(4))).join(',')})`;
};

/** Extracts DSP features for a single song and persists the features + 14D vector. */
export const indexSongAudioFeatures = async (
  songId: number,
  filePath: string,
  trx: DB | DBTransaction = db
) => {
  try {
    const dsp = await audioEngine.analyzeAudioFeatures(filePath);

    const songRow = await trx.query.songs.findFirst({
      where: { id: songId },
      columns: {
        id: true,
        duration: true,
        bpm: true,
        replayGainTrackGain: true,
        year: true
      }
    });

    if (!songRow) {
      return null;
    }

    const meta: VectorMetaInputs = {
      bpm: songRow.bpm,
      replayGainTrackGain: songRow.replayGainTrackGain,
      durationSecs: Number(songRow.duration),
      year: songRow.year
    };

    const vectorStr = build14DVector(dsp, meta);

    const record = {
      songId,
      rmsEnergy: dsp.rmsEnergy,
      crestFactor: dsp.crestFactor,
      zeroCrossingRate: dsp.zeroCrossingRate,
      spectralCentroid: dsp.spectralCentroid,
      lowEnergyRatio: dsp.lowEnergyRatio,
      midEnergyRatio: dsp.midEnergyRatio,
      highEnergyRatio: dsp.highEnergyRatio,
      estimatedBpm: dsp.estimatedBpm,
      pulseClarity: dsp.pulseClarity,
      featureVector: vectorStr,
      featureVersion: CURRENT_FEATURE_VERSION,
      updatedAt: new Date()
    };

    await trx.insert(songAudioFeatures).values(record).onConflictDoUpdate({
      target: songAudioFeatures.songId,
      set: record
    });

    logger.debug('Indexed audio features for song', {
      songId,
      estimatedBpm: dsp.estimatedBpm,
      pulseClarity: dsp.pulseClarity
    });

    return record;
  } catch (error) {
    logger.warn('Failed to index audio features for song', {
      songId,
      filePath,
      error: String(error)
    });

    // Track failed attempts to prevent infinite retry busy-loops
    const attempts = (failedSongAttempts.get(songId) ?? 0) + 1;
    failedSongAttempts.set(songId, attempts);

    if (attempts >= MAX_INDEXING_ATTEMPTS) {
      logger.warn('Max indexing attempts reached for song; writing fallback features record', {
        songId,
        filePath
      });
      try {
        const fallbackDsp: JsAudioFeatures = {
          rmsEnergy: 0.0,
          crestFactor: 1.0,
          zeroCrossingRate: 0.0,
          spectralCentroid: 1000.0,
          lowEnergyRatio: 0.33,
          midEnergyRatio: 0.34,
          highEnergyRatio: 0.33,
          estimatedBpm: 120.0,
          pulseClarity: 0.0
        };
        const fallbackMeta: VectorMetaInputs = {
          durationSecs: 180
        };
        const fallbackVector = build14DVector(fallbackDsp, fallbackMeta);
        const fallbackRecord = {
          songId,
          rmsEnergy: 0.0,
          crestFactor: 1.0,
          zeroCrossingRate: 0.0,
          spectralCentroid: 1000.0,
          lowEnergyRatio: 0.33,
          midEnergyRatio: 0.34,
          highEnergyRatio: 0.33,
          estimatedBpm: 120.0,
          pulseClarity: 0.0,
          featureVector: fallbackVector,
          featureVersion: CURRENT_FEATURE_VERSION,
          updatedAt: new Date()
        };
        await trx.insert(songAudioFeatures).values(fallbackRecord).onConflictDoUpdate({
          target: songAudioFeatures.songId,
          set: fallbackRecord
        });
      } catch (fallbackErr) {
        logger.error('Failed to write fallback features record for song', {
          songId,
          error: String(fallbackErr)
        });
      }
    }

    return null;
  }
};

const MAX_INDEXING_ATTEMPTS = 3;
const failedSongAttempts = new Map<number, number>();
const inFlightPlaybackIndexing = new Set<number>();

/**
 * Opportunistically fingerprints a single song upon playback. Runs independently of the bulk
 * background indexer pause state after a 2-second grace period. Skips immediately if the song
 * already has up-to-date audio features or is already being analyzed.
 */
export const indexSongOnPlayback = async (songId: number, filePath: string): Promise<void> => {
  if (inFlightPlaybackIndexing.has(songId)) {
    return;
  }

  try {
    const existing = await db.query.songAudioFeatures.findFirst({
      where: {
        songId,
        featureVersion: { gte: CURRENT_FEATURE_VERSION }
      },
      columns: {
        songId: true
      }
    });

    if (existing) {
      return;
    }

    inFlightPlaybackIndexing.add(songId);

    // 2-second grace period to ensure initial audio buffer initialization and UI playback start are undisturbed
    await new Promise((resolve) => setTimeout(resolve, 2000));

    logger.debug('Opportunistically indexing audio features for playing song', {
      songId,
      filePath
    });

    const record = await indexSongAudioFeatures(songId, filePath);
    if (record) {
      await broadcastIndexingStatus();
    }
  } catch (err) {
    logger.debug('Playback opportunistic feature indexing failed or was aborted', {
      songId,
      error: String(err)
    });
  } finally {
    inFlightPlaybackIndexing.delete(songId);
  }
};

const GENTLE_YIELD_MS = 100;
const FAST_BATCH_SIZE = 25;

let isIndexerRunning = false;
let isPaused = false;
let isFastMode = false;
let fastModeStartMs: number | null = null;
let fastModeIndexedCount = 0;
let stopRequested = false;
let currentSongInfo: {
  songId: number;
  title: string;
  artists?: string;
} | null = null;

let wasIndexingActive = false;
let wakePendingSleep: (() => void) | null = null;

const wakeIndexer = (): void => {
  const wake = wakePendingSleep;
  wakePendingSleep = null;
  wake?.();
};

const sleepOrWake = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    const onWake = () => {
      clearTimeout(timer);
      if (wakePendingSleep === onWake) wakePendingSleep = null;
      resolve();
    };
    const timer = setTimeout(onWake, ms);
    timer.unref?.();
    wakePendingSleep = onWake;
  });

export const broadcastIndexingStatus = async (customStatus?: FeatureIndexingStatus) => {
  try {
    const win =
      typeof BrowserWindow?.getAllWindows === 'function'
        ? BrowserWindow.getAllWindows()[0]
        : undefined;
    if (win && !win.isDestroyed() && win.webContents) {
      const status = customStatus ?? (await getFeatureIndexingStatus());
      win.webContents.send('app/recommendations/indexingProgress', status);

      if (typeof sendMessageToRenderer === 'function' && status.totalSongs > 0) {
        if (status.status === 'indexing') {
          wasIndexingActive = true;
          sendMessageToRenderer({
            messageCode: status.isFastMode
              ? 'AUDIO_FEATURE_INDEXING_FAST_PROGRESS'
              : 'AUDIO_FEATURE_INDEXING_PROGRESS',
            data: {
              total: status.totalSongs,
              value: status.indexedSongs
            }
          });
        } else if (wasIndexingActive && status.status === 'complete') {
          wasIndexingActive = false;
          sendMessageToRenderer({
            messageCode: 'AUDIO_FEATURE_INDEXING_PROGRESS',
            data: {
              total: status.totalSongs,
              value: status.totalSongs
            }
          });
        } else if (wasIndexingActive && (status.status === 'paused' || status.status === 'idle')) {
          wasIndexingActive = false;
          sendMessageToRenderer({
            messageCode: 'AUDIO_FEATURE_INDEXING_PAUSED',
            data: {
              total: status.totalSongs,
              value: status.indexedSongs
            }
          });
        }
      }
    }
  } catch {
    // Ignore error in environments without BrowserWindow
  }
};

export const getFeatureIndexingStatus = async (): Promise<FeatureIndexingStatus> => {
  try {
    const [totalRes] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(songs)
      .where(eq(songs.isBlacklisted, false));
    const totalSongs = totalRes?.count ?? 0;

    const [indexedRes] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(songAudioFeatures)
      .innerJoin(songs, eq(songAudioFeatures.songId, songs.id))
      .where(
        and(
          eq(songs.isBlacklisted, false),
          sql`${songAudioFeatures.featureVersion} >= ${CURRENT_FEATURE_VERSION}`
        )
      );
    const indexedSongs = indexedRes?.count ?? 0;

    const remainingSongs = Math.max(0, totalSongs - indexedSongs);
    const percentage = totalSongs > 0 ? Math.round((indexedSongs / totalSongs) * 100) : 100;

    let status: 'idle' | 'indexing' | 'paused' | 'complete' = 'idle';
    if (isPaused) {
      status = 'paused';
    } else if (isIndexerRunning && remainingSongs > 0) {
      status = 'indexing';
    } else if (remainingSongs === 0 && totalSongs > 0) {
      status = 'complete';
    } else {
      status = 'idle';
    }

    return {
      status,
      totalSongs,
      indexedSongs,
      remainingSongs,
      percentage,
      isFastMode,
      currentSong: status === 'indexing' ? currentSongInfo : null
    };
  } catch (error) {
    logger.warn('Failed to calculate feature indexing status', { error: String(error) });
    return {
      status: isPaused ? 'paused' : isIndexerRunning ? 'indexing' : 'idle',
      totalSongs: 0,
      indexedSongs: 0,
      remainingSongs: 0,
      percentage: 0,
      isFastMode,
      currentSong: null
    };
  }
};

export const setFeatureIndexingFastMode = async (enabled: boolean) => {
  isFastMode = enabled;
  if (enabled) {
    isPaused = false;
    fastModeStartMs = performance.now();
    fastModeIndexedCount = 0;
    const concurrency = await getEffectivePoolSize();
    logger.info('Fast audio feature indexing enabled.', { concurrency });
    if (!isIndexerRunning) {
      startBackgroundFeatureIndexer().catch((err) => {
        logger.error('Failed to start background feature indexer in fast mode.', { error: err });
      });
    } else {
      wakeIndexer();
      await broadcastIndexingStatus();
    }
  } else {
    if (fastModeStartMs !== null) {
      const elapsedMs = Math.round(performance.now() - fastModeStartMs);
      logger.info('Fast audio feature indexing disabled.', {
        indexedInFastMode: fastModeIndexedCount,
        elapsedMs
      });
      fastModeStartMs = null;
      fastModeIndexedCount = 0;
    }
    await broadcastIndexingStatus();
  }
};

export const pauseBackgroundFeatureIndexer = () => {
  isPaused = true;
  if (isFastMode) {
    isFastMode = false;
    fastModeStartMs = null;
    fastModeIndexedCount = 0;
  }
  currentSongInfo = null;
  broadcastIndexingStatus().catch((err) => {
    logger.debug('Failed to broadcast indexing status on pause.', { error: err });
  });
};

export const resumeBackgroundFeatureIndexer = () => {
  isPaused = false;
  if (!isIndexerRunning) {
    startBackgroundFeatureIndexer().catch((err) => {
      logger.error('Failed to resume background feature indexer.', { error: err });
    });
  } else {
    wakeIndexer();
    broadcastIndexingStatus().catch((err) => {
      logger.debug('Failed to broadcast indexing status on resume.', { error: err });
    });
  }
};

export const reindexAudioFeatures = async (mode: 'missing' | 'all' = 'missing') => {
  if (mode === 'all') {
    logger.info('Wiping audio features for full library re-indexing...');
    await db.delete(songAudioFeatures);
  }
  failedSongAttempts.clear();
  isPaused = false;
  await broadcastIndexingStatus();
  if (!isIndexerRunning) {
    startBackgroundFeatureIndexer().catch((err) => {
      logger.error('Failed to start background feature indexer after reindex.', { error: err });
    });
  } else {
    wakeIndexer();
  }
};

/**
 * Starts the background audio feature indexer. Processes unindexed songs in small batches with
 * non-blocking yields to avoid degrading UI performance or audio playback.
 */
export const startBackgroundFeatureIndexer = async () => {
  if (isIndexerRunning) return;
  isIndexerRunning = true;
  stopRequested = false;

  logger.info('Starting background recommendation feature indexer...');

  try {
    while (!stopRequested) {
      if (isPaused) {
        currentSongInfo = null;
        await sleepOrWake(1000);
        continue;
      }

      // Fetch a larger batch in fast mode so Tokio threads stay saturated without idle gaps.
      const batchLimit = isFastMode ? FAST_BATCH_SIZE : 3;
      const unindexed = await db
        .select({
          id: songs.id,
          title: songs.title,
          path: songs.path,
          duration: songs.duration,
          bpm: songs.bpm,
          replayGainTrackGain: songs.replayGainTrackGain,
          year: songs.year
        })
        .from(songs)
        .leftJoin(songAudioFeatures, eq(songs.id, songAudioFeatures.songId))
        .where(
          and(
            eq(songs.isBlacklisted, false),
            sql`(${songAudioFeatures.songId} IS NULL OR ${songAudioFeatures.featureVersion} < ${CURRENT_FEATURE_VERSION})`
          )
        )
        .limit(batchLimit);

      if (unindexed.length === 0) {
        currentSongInfo = null;
        if (isFastMode) {
          const elapsedMs =
            fastModeStartMs !== null ? Math.round(performance.now() - fastModeStartMs) : 0;
          logger.info('Fast audio feature indexing completed.', {
            indexedInFastMode: fastModeIndexedCount,
            elapsedMs
          });
          isFastMode = false;
          fastModeStartMs = null;
          fastModeIndexedCount = 0;
        }
        await broadcastIndexingStatus();
        // All songs indexed, sleep for 30s before checking again (wakeable on fast mode / resume)
        await sleepOrWake(30000);
        continue;
      }

      if (isFastMode) {
        const concurrency = await getEffectivePoolSize();
        const analyzed: Array<{ songId: number; dsp: JsAudioFeatures }> = [];
        let cursor = 0;

        const runSlot = async () => {
          while (cursor < unindexed.length && !stopRequested && !isPaused && isFastMode) {
            const item = unindexed[cursor];
            cursor += 1;
            try {
              const dsp = await audioEngine.analyzeAudioFeatures(item.path);
              analyzed.push({ songId: item.id, dsp });
            } catch (err) {
              // Delegate retry / fallback-record handling to single-song helper
              await indexSongAudioFeatures(item.id, item.path);
              logger.debug('Fast indexing fell back to single-song handler.', {
                songId: item.id,
                error: String(err)
              });
            }
          }
        };

        await Promise.all(Array.from({ length: Math.min(concurrency, unindexed.length) }, runSlot));

        if (analyzed.length > 0) {
          // Re-read current song metadata after DSP analysis so concurrent tag edits are reflected
          // and songs deleted during analysis are skipped cleanly.
          const currentRows = await db
            .select({
              id: songs.id,
              duration: songs.duration,
              bpm: songs.bpm,
              replayGainTrackGain: songs.replayGainTrackGain,
              year: songs.year
            })
            .from(songs)
            .where(
              inArray(
                songs.id,
                analyzed.map((entry) => entry.songId)
              )
            );
          const currentById = new Map(currentRows.map((row) => [row.id, row]));

          const recordsToPersist: (typeof songAudioFeatures.$inferInsert)[] = [];
          for (const { songId, dsp } of analyzed) {
            const current = currentById.get(songId);
            if (!current) continue;
            const meta: VectorMetaInputs = {
              bpm: current.bpm,
              replayGainTrackGain: current.replayGainTrackGain,
              durationSecs: Number(current.duration),
              year: current.year
            };
            recordsToPersist.push({
              songId,
              rmsEnergy: dsp.rmsEnergy,
              crestFactor: dsp.crestFactor,
              zeroCrossingRate: dsp.zeroCrossingRate,
              spectralCentroid: dsp.spectralCentroid,
              lowEnergyRatio: dsp.lowEnergyRatio,
              midEnergyRatio: dsp.midEnergyRatio,
              highEnergyRatio: dsp.highEnergyRatio,
              estimatedBpm: dsp.estimatedBpm,
              pulseClarity: dsp.pulseClarity,
              featureVector: build14DVector(dsp, meta),
              featureVersion: CURRENT_FEATURE_VERSION,
              updatedAt: new Date()
            });
          }

          if (recordsToPersist.length > 0) {
            try {
              await db.transaction(async (trx) => {
                for (const record of recordsToPersist) {
                  await trx.insert(songAudioFeatures).values(record).onConflictDoUpdate({
                    target: songAudioFeatures.songId,
                    set: record
                  });
                }
              });
              fastModeIndexedCount += recordsToPersist.length;
            } catch (batchWriteErr) {
              // A song may have been deleted between the metadata re-read and insert; fall back to
              // per-song upserts so a single FK violation never stops the background indexer loop.
              logger.debug(
                'Fast indexing batch insert failed; falling back to per-song persistence.',
                { error: String(batchWriteErr) }
              );
              for (const record of recordsToPersist) {
                try {
                  await db.insert(songAudioFeatures).values(record).onConflictDoUpdate({
                    target: songAudioFeatures.songId,
                    set: record
                  });
                  fastModeIndexedCount += 1;
                } catch (rowErr) {
                  logger.debug('Skipped audio-feature write for deleted or unavailable song.', {
                    songId: record.songId,
                    error: String(rowErr)
                  });
                }
              }
            }
          }
        }

        currentSongInfo = null;
        await broadcastIndexingStatus();
        continue;
      }

      for (const item of unindexed) {
        if (stopRequested || isPaused || isFastMode) break;

        let artistsString = '';
        try {
          const artistRows = await db
            .select({ name: artists.name })
            .from(artistsSongs)
            .innerJoin(artists, eq(artistsSongs.artistId, artists.id))
            .where(eq(artistsSongs.songId, item.id));
          artistsString = artistRows.map((a) => a.name).join(', ');
        } catch {
          // ignore error fetching artist names
        }

        currentSongInfo = {
          songId: item.id,
          title: item.title,
          artists: artistsString || undefined
        };

        await broadcastIndexingStatus();

        await indexSongAudioFeatures(item.id, item.path);

        currentSongInfo = null;
        await broadcastIndexingStatus();

        // Gentle yield between songs so background indexing stays invisible during playback.
        await new Promise((resolve) => setTimeout(resolve, GENTLE_YIELD_MS));
      }
    }
  } catch (err) {
    logger.error('Background feature indexer encountered error', { error: String(err) });
  } finally {
    isIndexerRunning = false;
    currentSongInfo = null;
    await broadcastIndexingStatus().catch((err) => {
      logger.debug('Failed to broadcast indexing status on shutdown.', { error: err });
    });
  }
};

export const stopBackgroundFeatureIndexer = () => {
  stopRequested = true;
  wakeIndexer();
};

/** Retrieves the stored DSP audio features for a specific song, if indexed. */
export const getSongAudioFeatures = async (
  songId: number
): Promise<SongAudioFeaturesData | null> => {
  try {
    const row = await db.query.songAudioFeatures.findFirst({
      where: { songId }
    });

    if (!row) {
      return null;
    }

    return {
      songId: row.songId,
      rmsEnergy: row.rmsEnergy,
      crestFactor: row.crestFactor,
      zeroCrossingRate: row.zeroCrossingRate,
      spectralCentroid: row.spectralCentroid,
      lowEnergyRatio: row.lowEnergyRatio,
      midEnergyRatio: row.midEnergyRatio,
      highEnergyRatio: row.highEnergyRatio,
      estimatedBpm: row.estimatedBpm,
      pulseClarity: row.pulseClarity,
      featureVersion: row.featureVersion,
      globalListeners: row.globalListeners,
      globalPlaycount: row.globalPlaycount,
      updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null
    };
  } catch (error) {
    logger.warn('Failed to retrieve song audio features', { songId, error: String(error) });
    return null;
  }
};

/**
 * On-demand action to analyze and index acoustic DSP features for a specific song. Finds the song
 * path, computes the features, persists them to the DB, and broadcasts updated status.
 */
export const analyzeAndIndexSingleSong = async (
  songId: number
): Promise<SongAudioFeaturesData | null> => {
  try {
    const song = await db.query.songs.findFirst({
      where: { id: songId },
      columns: {
        id: true,
        path: true
      }
    });

    if (!song) {
      logger.warn('Cannot analyze song features: song not found', { songId });
      return null;
    }

    const resolved = resolveSongFilePath(song.path);
    const realFilePath = removeDefaultAppProtocolFromFilePath(resolved);

    await indexSongAudioFeatures(songId, realFilePath);
    await broadcastIndexingStatus();

    return await getSongAudioFeatures(songId);
  } catch (error) {
    logger.error('Failed on-demand song feature analysis', { songId, error: String(error) });
    return null;
  }
};

// End of feature indexer logic
