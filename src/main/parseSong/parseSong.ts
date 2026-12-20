import fs from 'fs/promises';
import path from 'path';

import { db } from '@main/db/db';
import { linkArtworksToSong } from '@main/db/queries/artworks';
import { isSongWithPathAvailable, saveSong } from '@main/db/queries/songs';
import { removeUnparsableSongByPath, upsertUnparsableSong } from '@main/db/queries/unparsableSongs';
import type { songs } from '@main/db/schema';
import { File } from 'node-taglib-sharp';

import logger from '../logger';
import { dataUpdateEvent, sendMessageToRenderer } from '../main';
import {
  cleanupPreparedArtworks,
  persistPreparedArtworks,
  prepareArtworkFiles
} from '../other/artworks';
import { generatePalettes } from '../other/generatePalette';
import { indexSongAudioFeatures } from '../recommendations/featureIndexer';
import manageAlbumArtistOfParsedSong from './manageAlbumArtistOfParsedSong';
import manageAlbumsOfParsedSong from './manageAlbumsOfParsedSong';
import manageArtistsOfParsedSong from './manageArtistsOfParsedSong';
import manageGenresOfParsedSong from './manageGenresOfParsedSong';
// import { timeEnd, timeStart } from './utils/measureTimeUsage';

const pathsQueue = new Set<string>();
export const ARTIST_SEPARATOR_REGEX = /[,&]/gm;

const TRANSIENT_ERROR_CODES = new Set(['EBUSY', 'EAGAIN', 'EACCES', 'EPERM', 'EMFILE', 'ENFILE']);
export const RETRY_DELAYS_MS = [500, 1000, 2000, 4000] as const;

export const isTransientParseError = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false;
  const code = (error as NodeJS.ErrnoException).code;
  if (code && TRANSIENT_ERROR_CODES.has(code)) return true;
  return /\b(ebusy|eagain|eacces|eperm|resource busy|locked)\b/i.test(error.message);
};

export const isIncompleteFileParseError = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false;
  return /mpeg audio header not found|end of stream|unexpected eof|corrupt|invalid.*header/i.test(
    error.message
  );
};

export interface TryToParseSongOptions {
  retryIncompleteFile?: boolean;
}

export const waitForDelay = (ms: number, abortSignal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (abortSignal?.aborted) {
      reject(abortSignal.reason ?? new Error('Aborted'));
      return;
    }

    const onAbort = () => {
      clearTimeout(timer);
      reject(abortSignal?.reason ?? new Error('Aborted'));
    };

    const timer = setTimeout(() => {
      abortSignal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    abortSignal?.addEventListener('abort', onAbort, { once: true });
  });

export const tryToParseSong = (
  songPath: string,
  folderId?: number,
  reparseToSync = false,
  generatePalettesAfterParsing = false,
  noRendererMessages = false,
  abortSignal?: AbortSignal,
  options?: TryToParseSongOptions
) => {
  const songFileName = path.basename(songPath);
  const isSongInPathsQueue = pathsQueue.has(songPath);
  const retryIncompleteFile = options?.retryIncompleteFile ?? false;

  // Here paths queue is used to prevent parsing the same song multiple times due to the event being fired multiple times for the same song even before they are parsed. So if the same is going to start the parsing process, it will stop the process if the song path is in the songPaths queue.
  if (!isSongInPathsQueue) {
    pathsQueue.add(songPath);

    const runWithRetry = async (): Promise<void> => {
      try {
        for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
          if (abortSignal?.aborted) {
            throw abortSignal.reason ?? new Error('Song parsing aborted');
          }

          try {
            await parseSong(songPath, folderId, reparseToSync, noRendererMessages, true);
            logger.debug(`song added to the library.`, { songPath });
            const removedUnparsable = await removeUnparsableSongByPath(songPath).catch((err) => {
              logger.debug('Failed to clear unparsable song record after parse success.', {
                err,
                songPath
              });
              return false;
            });
            if (removedUnparsable) {
              dataUpdateEvent('songs/unparsableSongs');
            }
            if (generatePalettesAfterParsing) setTimeout(generatePalettes, 1500);

            dataUpdateEvent('songs/newSong');
            return;
          } catch (error) {
            const isRetryable =
              isTransientParseError(error) ||
              (retryIncompleteFile && isIncompleteFileParseError(error));
            const canRetry = isRetryable && attempt < RETRY_DELAYS_MS.length;
            if (!canRetry) {
              logger.error('Error occurred when parsing a song.', {
                error,
                absoluteFilePath: songPath
              });
              logger.debug(
                isRetryable
                  ? `Failed to parse a newly added song while the app is open. Failed ${RETRY_DELAYS_MS.length} of ${RETRY_DELAYS_MS.length} retry efforts.`
                  : 'Failed to parse song due to a non-retryable error.',
                { error, songPath }
              );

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
                  data: { name: songFileName, path: songPath }
                });
              }
              throw error;
            }

            const delayMs = RETRY_DELAYS_MS[attempt];
            logger.debug(
              `Failed to parse song data. Retrying in ${delayMs}ms (attempt ${attempt + 1}/${RETRY_DELAYS_MS.length}).`,
              { error, songPath }
            );
            await waitForDelay(delayMs, abortSignal);
          }
        }
      } finally {
        pathsQueue.delete(songPath);
      }
    };

    return runWithRetry();
  }
  logger.info('Song parsing ignored because it is not eligible.', {
    songPath,
    reason: {
      isSongInPathsQueue
    }
  });
  return undefined;
};

const parseQueue = new Set<string>();

export const parseSong = async (
  absoluteFilePath: string,
  folderId?: number,
  reparseToSync = false,
  noRendererMessages = false,
  suppressErrorLog = false
): Promise<SongData | undefined> => {
  // const start = timeStart();
  logger.debug(`Starting the parsing process of song '${path.basename(absoluteFilePath)}'.`);

  // Check if already parsing this file (prevents concurrent parses of same file)
  const isSongInParseQueue = parseQueue.has(absoluteFilePath);
  if (isSongInParseQueue) {
    logger.debug('Song not eligable for parsing.', {
      absoluteFilePath,
      reason: {
        isSongInParseQueue
      }
    });
    return undefined;
  }

  // const start1 = timeEnd(start, 'Time to fetch songs,artists,albums,genres');

  try {
    // const songFileStream = createReadStream(absoluteFilePath);

    // songFileStream.on('error', (err) => {
    //  logger.debug(err);
    //   throw err;
    // });

    // if (!songFileStream.readable)
    //  logger.debug('song stream not readable', undefined, 'ERROR');

    const stats = await fs.stat(absoluteFilePath);
    const file = File.createFromPath(absoluteFilePath);
    const metadata = file.tag;

    // songFileStream.close();

    // const start2 = timeEnd(start1, 'Time to fetch stats and parse metadata');

    const isSongAvailable = await isSongWithPathAvailable(absoluteFilePath);
    const isSongEligibleForParsing = metadata && (reparseToSync || !isSongAvailable);

    if (isSongEligibleForParsing) {
      parseQueue.add(absoluteFilePath);

      // timeEnd(start2, 'Time to start organizing metadata');

      const songTitle =
        metadata.title ||
        path.basename(absoluteFilePath, path.extname(absoluteFilePath)) ||
        'Unknown Title';

      // const start3 = timeStart();

      // const start4 = timeEnd(start3, 'Time to generate random id');

      // const coverBuffer = await generateCoverBuffer(metadata.common.picture);

      // const start6 = timeEnd(start4, 'Time to generate store artwork');

      // const palette = await generatePalette(coverBuffer, false);

      // const start7 = timeEnd(start6, 'Time to generate palette');

      // if (metadata.common.lyrics)
      //   consolelogger.debug(metadata.common.title, metadata.common.lyrics);

      const artistsData = getArtistNamesFromSong(metadata.performers.join(', '));
      const albumArtistsData = getArtistNamesFromSong(metadata.albumArtists.join(', '));
      const albumData = getAlbumInfoFromSong(metadata.album);
      const genresData = getGenreInfoFromSong(metadata.genres);

      const songInfo: typeof songs.$inferInsert = {
        title: songTitle,
        duration: Number(
          getSongDurationFromSong(file.properties.durationMilliseconds / 1000).toFixed(2)
        ),
        year: metadata.year || undefined,
        path: absoluteFilePath,
        sampleRate: file.properties.audioSampleRate,
        bitRate: file.properties.audioBitrate ? Math.ceil(file.properties.audioBitrate) : undefined,
        noOfChannels: file.properties.audioChannels,
        diskNumber: metadata.disc ?? undefined,
        trackNumber: metadata.track ?? undefined,
        mbid: metadata.musicBrainzTrackId || undefined,
        bpm:
          metadata.beatsPerMinute && metadata.beatsPerMinute > 0
            ? Math.round(metadata.beatsPerMinute)
            : undefined,
        initialKey: metadata.initialKey || undefined,
        replayGainTrackGain: !Number.isNaN(metadata.replayGainTrackGain)
          ? metadata.replayGainTrackGain
          : undefined,
        replayGainTrackPeak: !Number.isNaN(metadata.replayGainTrackPeak)
          ? metadata.replayGainTrackPeak
          : undefined,
        grouping: metadata.grouping || undefined,
        publisher: metadata.publisher || undefined,
        isCompilation: Boolean(metadata.isCompilation),
        bitsPerSample: file.properties.bitsPerSample || undefined,
        isrc: metadata.isrc || undefined,
        fileCreatedAt: stats ? stats.birthtime : new Date(),
        fileModifiedAt: stats ? stats.mtime : new Date(),
        folderId
      };

      const preparedArtworks = await prepareArtworkFiles(
        'songs',
        metadata.pictures?.at(0) ? metadata.pictures[0].data.toByteArray() : undefined
      );

      let res: {
        songData: typeof songs.$inferSelect;
        linkedArtworks: Awaited<ReturnType<typeof linkArtworksToSong>>;
        relevantAlbum: Awaited<ReturnType<typeof manageAlbumsOfParsedSong>>['relevantAlbum'];
        newAlbum: Awaited<ReturnType<typeof manageAlbumsOfParsedSong>>['newAlbum'];
        newArtists: Awaited<ReturnType<typeof manageArtistsOfParsedSong>>['newArtists'];
        relevantArtists: Awaited<ReturnType<typeof manageArtistsOfParsedSong>>['relevantArtists'];
        newGenres: Awaited<ReturnType<typeof manageGenresOfParsedSong>>['newGenres'];
        relevantGenres: Awaited<ReturnType<typeof manageGenresOfParsedSong>>['relevantGenres'];
        relevantAlbumArtists: Awaited<
          ReturnType<typeof manageAlbumArtistOfParsedSong>
        >['relevantAlbumArtists'];
        newAlbumArtists: Awaited<
          ReturnType<typeof manageAlbumArtistOfParsedSong>
        >['newAlbumArtists'];
      };

      try {
        res = await db.transaction(async (trx) => {
          const songData = await saveSong(songInfo, trx);

          const artworkData = await persistPreparedArtworks(preparedArtworks, trx);

          const linkedArtworks = await linkArtworksToSong(
            artworkData.map((artwork) => ({
              songId: songData.id,
              artworkId: artwork.id
            })),
            trx
          );

          // const start8 = timeEnd(start6, 'Time to create songInfo basic object');

          const { relevantAlbum, newAlbum } = await manageAlbumsOfParsedSong(
            {
              songId: songData.id,
              artworkId: artworkData[0].id,
              songYear: songData.year,
              artists: artistsData,
              albumArtists: albumArtistsData,
              albumName: albumData,
              mbid: metadata.musicBrainzReleaseId || undefined
            },
            trx
          );
          // const start9 = timeEnd(start8, 'Time to manage albums');

          // if (songInfo.album && relevantAlbum)
          //   songInfo.album = {
          //     name: relevantAlbum.title,
          //     albumId: relevantAlbum.albumId
          //   };

          // const start10 = timeEnd(
          //   start9,
          //   'Time to update album data in songInfo object'
          // );
          const { newArtists, relevantArtists } = await manageArtistsOfParsedSong(
            {
              artworkId: artworkData[0].id,
              songId: songData.id,
              songArtists: artistsData,
              mbid: metadata.musicBrainzArtistId || undefined
            },
            trx
          );
          // const start11 = timeEnd(start10, 'Time to manage artists');

          const { newAlbumArtists, relevantAlbumArtists } = await manageAlbumArtistOfParsedSong(
            { albumArtists: albumArtistsData, albumId: relevantAlbum?.id },
            trx
          );

          // const start12 = timeEnd(
          //   start11,
          //   'Time to update artist data in songInfo object'
          // );

          const { newGenres, relevantGenres } = await manageGenresOfParsedSong(
            {
              artworkId: artworkData[0].id,
              songId: songData.id,
              songGenres: genresData
            },
            trx
          );

          return {
            songData,
            linkedArtworks,
            relevantAlbum,
            newAlbum,
            newArtists,
            relevantArtists,
            newGenres,
            relevantGenres,
            relevantAlbumArtists,
            newAlbumArtists
          };
        });
      } catch (error) {
        await cleanupPreparedArtworks(preparedArtworks);
        throw error;
      }

      // Asynchronously trigger acoustic feature extraction
      indexSongAudioFeatures(res.songData.id, absoluteFilePath).catch((err) => {
        logger.debug('Background feature extraction deferred/failed', { err });
      });

      logger.debug(`Song parsing completed successfully.`, {
        songId: res.songData.id,
        title: res.songData.title,
        artistCount: res.relevantArtists.length,
        albumCount: 1,
        genreCount: res.relevantGenres.length
      });

      dataUpdateEvent('songs/newSong', [res.songData.id]);

      parseQueue.delete(absoluteFilePath);

      // timeEnd(start14, 'Time to reach end of the parsing process.');

      // const start15 = timeEnd(start, 'Time to finish the parsing process.');

      if (res.newArtists.length > 0) {
        dataUpdateEvent(
          'artists/newArtist',
          res.newArtists.map((x) => x.id)
        );
      }
      if (res.relevantArtists.length > 0) {
        dataUpdateEvent(
          'artists',
          res.relevantArtists.map((x) => x.id)
        );
      }
      if (res.newAlbum) dataUpdateEvent('albums/newAlbum', [res.newAlbum.id]);
      if (res.relevantAlbum) dataUpdateEvent('albums', [res.relevantAlbum.id]);
      if (res.newGenres.length > 0) {
        dataUpdateEvent(
          'genres/newGenre',
          res.newGenres.map((x) => x.id)
        );
      }
      if (res.relevantGenres.length > 0) {
        dataUpdateEvent(
          'genres',
          res.relevantGenres.map((x) => x.id)
        );
      }

      if (!noRendererMessages) {
        sendMessageToRenderer({
          messageCode: 'PARSE_SUCCESSFUL',
          data: { name: songTitle, songId: res.songData.id }
        });
      }

      // timeEnd(
      //   start15,
      //   'Time to finalize the data events of the parsing process.'
      // );

      // timeEnd(start, 'Total time taken for the parsing process.');

      return undefined;
    }
    logger.debug('Song not eligable for parsing.', {
      absoluteFilePath,
      reason: {
        isSongArrayAvailable: true
      }
    });
    return undefined;
  } catch (error) {
    if (!suppressErrorLog) {
      logger.error(`Error occurred when parsing a song.`, {
        error,
        absoluteFilePath
      });
    }
    throw error;
  } finally {
    parseQueue.delete(absoluteFilePath);
  }
};

export const getArtistNamesFromSong = (artists?: string) => {
  if (artists) {
    const splittedArtists = artists
      .split(ARTIST_SEPARATOR_REGEX)
      .map((artist) => artist.trim())
      .filter((a) => a.length > 0);

    return splittedArtists;
  }
  return [];
};

export const getSongDurationFromSong = (duration?: number) => {
  if (typeof duration === 'number') {
    const fixedDuration = duration.toFixed(2);
    return parseFloat(fixedDuration);
  }
  return 0;
};

export const getAlbumInfoFromSong = (album?: string) => {
  if (album) return album;
  return undefined;
};

export const getGenreInfoFromSong = (genres?: string[]) => {
  if (Array.isArray(genres) && genres.length > 0) return genres;

  return [];
};
