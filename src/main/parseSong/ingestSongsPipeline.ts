import fs from 'fs/promises';
import path from 'path';

import { getExistingSongPaths } from '@main/db/queries/songs';
import {
  getUnparsableSongs,
  removeUnparsableSongByPath,
  upsertUnparsableSong
} from '@main/db/queries/unparsableSongs';

import { DEFAULT_ARTWORK_SAVE_LOCATION } from '../filesystem';
import logger from '../logger';
import { dataUpdateEvent, sendMessageToRenderer } from '../main';
import { getDefaultArtworkPaths } from '../other/artworks';
import { generatePalettes } from '../other/generatePalette';
import type { ParsedSongBatchItem } from '../workers/parseWorkerTypes';
import { getEffectivePoolSize, parseSongInWorker } from '../workers/songParseWorkerPool';
import {
  type BatchCommitResult,
  commitParsedSongsBatch,
  createBatchImportCache
} from './batchCommitParsedSongs';
import { releaseSongPaths, reserveSongPaths } from './inFlightSongPaths';
import { isTransientParseError, RETRY_DELAYS_MS, waitForDelay } from './parseSong';

const COMMIT_BATCH_SIZE = 25;
const FLUSH_INTERVAL_MS = 250;

export interface IngestSongInput {
  songPath: string;
  folderId?: number;
}

export interface IngestSongsPipelineOptions {
  abortSignal?: AbortSignal;
  emitProgress?: boolean;
  noRendererMessages?: boolean;
  scheduleFallbackPalettes?: boolean;
  onSongTiming?: (songPath: string, durationMs: number) => void;
}

export interface IngestSongsPipelineSummary {
  totalDiscovered: number;
  skippedExisting: number;
  committed: number;
  failed: number;
  songsMissingPalette: number;
}

const emitBatchEvents = (res: BatchCommitResult): void => {
  if (res.songIds.length > 0) dataUpdateEvent('songs/newSong', res.songIds);
  if (res.newArtistIds.length > 0) dataUpdateEvent('artists/newArtist', res.newArtistIds);
  if (res.artistIds.length > 0) dataUpdateEvent('artists', res.artistIds);
  if (res.newAlbumIds.length > 0) dataUpdateEvent('albums/newAlbum', res.newAlbumIds);
  if (res.albumIds.length > 0) dataUpdateEvent('albums', res.albumIds);
  if (res.newGenreIds.length > 0) dataUpdateEvent('genres/newGenre', res.newGenreIds);
  if (res.genreIds.length > 0) dataUpdateEvent('genres', res.genreIds);
};

const recordFailure = async (
  songPath: string,
  error: unknown,
  noRendererMessages: boolean
): Promise<void> => {
  logger.error('Error occurred when parsing a song.', { error, absoluteFilePath: songPath });

  const stats = await fs.stat(songPath).catch(() => undefined);
  if (stats) {
    await upsertUnparsableSong({
      path: songPath,
      errorMessage: error instanceof Error ? error.message : String(error),
      fileModifiedAt: stats.mtime
    })
      .then(() => {
        dataUpdateEvent('songs/unparsableSongs');
      })
      .catch((dbError) => {
        logger.debug('Failed to record unparsable song.', { dbError, songPath });
      });
  }

  if (!noRendererMessages) {
    sendMessageToRenderer({
      messageCode: 'PARSE_FAILED',
      data: { name: path.basename(songPath), path: songPath }
    });
  }
};

const parseWithRetryInWorker = async (
  songPath: string,
  defaultSongCoverPath: string,
  abortSignal?: AbortSignal
) => {
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    if (abortSignal?.aborted) {
      throw abortSignal.reason ?? new Error('Song parsing aborted');
    }
    try {
      return await parseSongInWorker(
        songPath,
        DEFAULT_ARTWORK_SAVE_LOCATION,
        defaultSongCoverPath,
        abortSignal
      );
    } catch (error) {
      const canRetry = isTransientParseError(error) && attempt < RETRY_DELAYS_MS.length;
      if (!canRetry) throw error;
      await waitForDelay(RETRY_DELAYS_MS[attempt], abortSignal);
    }
  }
  throw new Error(`Exhausted retries parsing '${songPath}'.`);
};

/**
 * Streams a list of candidate audio files through the `node:worker_threads` pool and commits
 * results into PGlite using a fast-start ramp followed by micro-batched transactions.
 */
export const ingestSongsWithWorkers = async (
  inputs: IngestSongInput[],
  options: IngestSongsPipelineOptions = {}
): Promise<IngestSongsPipelineSummary> => {
  const {
    abortSignal,
    emitProgress = true,
    noRendererMessages = false,
    scheduleFallbackPalettes = true,
    onSongTiming
  } = options;

  const summary: IngestSongsPipelineSummary = {
    totalDiscovered: inputs.length,
    skippedExisting: 0,
    committed: 0,
    failed: 0,
    songsMissingPalette: 0
  };

  if (inputs.length === 0) return summary;

  // Reserve candidate paths synchronously before the first await so concurrent ingestion calls
  // and legacy `tryToParseSong` runs cannot submit duplicate inserts for the same file.
  const reservedPaths = reserveSongPaths(inputs.map((input) => input.songPath));

  try {
    // Single batch lookups replace N individual per-song existence & unparsable-clear queries.
    const [existingPaths, knownUnparsable] = await Promise.all([
      getExistingSongPaths(),
      getUnparsableSongs({ includeDismissed: true })
    ]);
    const unparsablePathSet = new Set(knownUnparsable.map((entry) => entry.path));
    const seenInBatch = new Set<string>();
    const toParse: IngestSongInput[] = [];

    for (const input of inputs) {
      if (
        !reservedPaths.has(input.songPath) ||
        existingPaths.has(input.songPath) ||
        seenInBatch.has(input.songPath)
      ) {
        summary.skippedExisting += 1;
        continue;
      }
      seenInBatch.add(input.songPath);
      toParse.push(input);
    }

    if (toParse.length === 0) {
      if (emitProgress) {
        sendMessageToRenderer({
          messageCode: 'AUDIO_PARSING_PROCESS_UPDATE',
          data: { total: inputs.length, value: inputs.length }
        });
      }
      return summary;
    }

    const defaultSongCoverPath = getDefaultArtworkPaths('songs').realArtworkPath;
    const cache = createBatchImportCache();
    const pending: ParsedSongBatchItem[] = [];
    let flushTimer: NodeJS.Timeout | null = null;
    let flushChain: Promise<void> = Promise.resolve();
    let processedCount = summary.skippedExisting;
    let anyUnparsableCleared = false;
    const workerCount = await getEffectivePoolSize();
    const pipelineStart = performance.now();
    const inFlightLimit = Math.max(2, workerCount * 2);

    logger.info('Starting song parsing pipeline.', {
      totalDiscovered: inputs.length,
      toParse: toParse.length,
      skippedExisting: summary.skippedExisting,
      workerCount,
      inFlightLimit
    });

    const doFlush = async (): Promise<void> => {
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      if (pending.length === 0) return;

      const batch = pending.splice(0, pending.length);
      const res = await commitParsedSongsBatch(batch, cache);

      summary.committed += res.committedCount;
      summary.songsMissingPalette += res.songsMissingPalette;
      processedCount += res.committedCount;

      const elapsedMs = Math.round(performance.now() - pipelineStart);
      const songsPerSec =
        elapsedMs > 0 ? Number(((summary.committed * 1000) / elapsedMs).toFixed(2)) : 0;
      const percent = Math.round((processedCount / inputs.length) * 100);

      logger.verbose('Song parsing batch committed.', {
        batchCommitted: res.committedCount,
        batchFailed: res.failedItems.length,
        processed: processedCount,
        total: inputs.length,
        percent,
        elapsedMs,
        songsPerSec,
        workerCount
      });

      if (res.committedCount > 0) {
        emitBatchEvents(res);
      }

      for (const failed of res.failedItems) {
        summary.failed += 1;
        processedCount += 1;
        await recordFailure(failed.item.payload.songPath, failed.error, noRendererMessages);
      }

      if (emitProgress) {
        sendMessageToRenderer({
          messageCode: 'AUDIO_PARSING_PROCESS_UPDATE',
          data: { total: inputs.length, value: processedCount }
        });
      }
    };

    const scheduleFlush = (force: boolean): Promise<void> => {
      if (force) {
        flushChain = flushChain.then(doFlush);
        return flushChain;
      }
      if (!flushTimer) {
        flushTimer = setTimeout(() => {
          flushTimer = null;
          flushChain = flushChain.then(doFlush);
        }, FLUSH_INTERVAL_MS);
      }
      return Promise.resolve();
    };

    let cursor = 0;
    // Keep enough in-flight worker tasks to saturate the pool without unbounded memory buildup.

    const runWorkerSlot = async (): Promise<void> => {
      while (cursor < toParse.length) {
        if (abortSignal?.aborted) break;
        const input = toParse[cursor];
        cursor += 1;
        const songStart = performance.now();

        try {
          const payload = await parseWithRetryInWorker(
            input.songPath,
            defaultSongCoverPath,
            abortSignal
          );

          if (unparsablePathSet.has(input.songPath)) {
            const removed = await removeUnparsableSongByPath(input.songPath).catch(() => false);
            if (removed) anyUnparsableCleared = true;
          }

          pending.push({ payload, folderId: input.folderId });
          if (pending.length >= COMMIT_BATCH_SIZE) {
            await scheduleFlush(true);
          } else {
            await scheduleFlush(false);
          }

          onSongTiming?.(input.songPath, performance.now() - songStart);
        } catch (error) {
          if (abortSignal?.aborted) break;
          summary.failed += 1;
          processedCount += 1;
          await recordFailure(input.songPath, error, noRendererMessages);
          onSongTiming?.(input.songPath, performance.now() - songStart);
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(inFlightLimit, toParse.length) }, runWorkerSlot)
    );
    await scheduleFlush(true);
    await flushChain;

    if (anyUnparsableCleared) {
      dataUpdateEvent('songs/unparsableSongs');
    }

    if (scheduleFallbackPalettes && summary.songsMissingPalette > 0) {
      setTimeout(generatePalettes, 1500);
    }

    const totalElapsedMs = Math.round(performance.now() - pipelineStart);
    const totalSongsPerSec =
      totalElapsedMs > 0 ? Number(((summary.committed * 1000) / totalElapsedMs).toFixed(2)) : 0;

    logger.info('Song parsing pipeline completed.', {
      totalDiscovered: summary.totalDiscovered,
      committed: summary.committed,
      skippedExisting: summary.skippedExisting,
      failed: summary.failed,
      songsMissingPalette: summary.songsMissingPalette,
      elapsedMs: totalElapsedMs,
      songsPerSec: totalSongsPerSec,
      workerCount
    });

    return summary;
  } finally {
    releaseSongPaths(reservedPaths);
  }
};
