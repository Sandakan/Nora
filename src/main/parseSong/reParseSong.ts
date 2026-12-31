import fs from 'fs/promises';
import path from 'path';

import { normalizeGenres } from '@common/normalizeGenres';
import { db } from '@main/db/db';
import {
  deleteUnreferencedArtworks,
  getArtworkIdsOfSong,
  linkArtworksToSong,
  unlinkAllArtworksFromSong
} from '@main/db/queries/artworks';
import { getSongByPath, updateSongByPath } from '@main/db/queries/songs';
import { songAudioFeatures, type songs } from '@main/db/schema';
import { convertToSongData } from '@main/utils/convert';
import { eq } from 'drizzle-orm';
import { File } from 'node-taglib-sharp';

import { toPathKey } from '../fs/folderPathUtils';
import { removeDefaultAppProtocolFromFilePath } from '../fs/resolveFilePaths';
import logger from '../logger';
import { dataUpdateEvent, sendMessageToRenderer } from '../main';
import {
  cleanupPreparedArtworks,
  persistPreparedArtworks,
  prepareArtworkFiles,
  removeManagedArtworkFilesByPaths
} from '../other/artworks';
import { generatePalettes } from '../other/generatePalette';
import {
  removeDeletedAlbumDataOfSong,
  removeDeletedArtistDataOfSong,
  removeDeletedGenreDataOfSong
} from '../removeSongsFromLibrary';
import manageAlbumArtistOfParsedSong from './manageAlbumArtistOfParsedSong';
import manageAlbumsOfParsedSong from './manageAlbumsOfParsedSong';
import manageArtistsOfParsedSong from './manageArtistsOfParsedSong';
import manageGenresOfParsedSong from './manageGenresOfParsedSong';
import {
  getAlbumInfoFromSong,
  getArtistNamesFromSong,
  getSongDurationFromSong,
  isIncompleteFileParseError,
  isTransientParseError,
  RETRY_DELAYS_MS,
  waitForDelay
} from './parseSong';

const inFlightReparses = new Map<string, Promise<SongData | undefined>>();

const readSongFileWithRetry = async (songPath: string) => {
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      const stats = await fs.stat(songPath);
      const file = File.createFromPath(songPath);
      return { stats, file };
    } catch (error) {
      const isRetryable = isTransientParseError(error) || isIncompleteFileParseError(error);
      if (!isRetryable || attempt >= RETRY_DELAYS_MS.length) {
        throw error;
      }

      const delayMs = RETRY_DELAYS_MS[attempt];
      logger.debug(
        `Failed to read song metadata during reparse. Retrying in ${delayMs}ms (attempt ${attempt + 1}/${RETRY_DELAYS_MS.length}).`,
        { error, songPath }
      );
      await waitForDelay(delayMs);
    }
  }

  throw new Error(`Exhausted retries reading song file: ${songPath}`);
};

const runReParseSong = async (
  filePath: string,
  songPath: string
): Promise<SongData | undefined> => {
  const songData = await getSongByPath(songPath);
  try {
    if (songData) {
      const song = convertToSongData(songData);
      const { songId, isArtworkAvailable, artworkPaths: oldArtworkPaths } = song;
      const { stats, file } = await readSongFileWithRetry(songPath);
      const metadata = file.tag;

      const songTitle =
        metadata.title || path.basename(songPath, path.extname(songPath)) || 'Unknown Title';

      if (metadata) {
        const updatedSong: Partial<typeof songs.$inferInsert> = {
          title: songTitle,
          duration: Number(
            getSongDurationFromSong(file.properties.durationMilliseconds / 1000).toFixed(2)
          ),
          year: metadata.year || undefined,
          path: songPath,
          sampleRate: file.properties.audioSampleRate,
          bitRate: file.properties.audioBitrate
            ? Math.ceil(file.properties.audioBitrate)
            : undefined,
          noOfChannels: file.properties.audioChannels,
          diskNumber: metadata.disc ?? undefined,
          trackNumber: metadata.track ?? undefined,
          mbid: metadata.musicBrainzTrackId || songData.mbid || undefined,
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
          fileModifiedAt: stats ? stats.mtime : new Date()
        };

        const artistsData = getArtistNamesFromSong(metadata.performers.join(', '));
        const albumArtistsData = getArtistNamesFromSong(metadata.albumArtists.join(', '));
        const albumData = getAlbumInfoFromSong(metadata.album);
        const genresData = normalizeGenres(metadata.genres);

        const preparedArtworks = await prepareArtworkFiles(
          'songs',
          metadata.pictures?.at(0) ? metadata.pictures[0].data.toByteArray() : undefined
        );

        let deletedOrphanedArtworks: { path: string }[] = [];
        try {
          deletedOrphanedArtworks = await db.transaction(async (trx) => {
            await removeDeletedArtistDataOfSong(song, trx);
            await removeDeletedAlbumDataOfSong(song, trx);
            await removeDeletedGenreDataOfSong(song, trx);

            // No need to delete playlists, play events, seek events, or skip events as they will be the same even after re-parsing.

            await updateSongByPath(songPath, updatedSong, trx);
            // Invalidate cached audio features so deferred background/playback indexing recomputes
            // them for the updated file or metadata.
            await trx.delete(songAudioFeatures).where(eq(songAudioFeatures.songId, songData.id));

            const oldArtworkIdRows = await getArtworkIdsOfSong(songData.id, trx);
            await unlinkAllArtworksFromSong(songData.id, trx);

            const artworkData = await persistPreparedArtworks(preparedArtworks, trx);
            const newArtworkIds = new Set(artworkData.map((a) => a.id));
            const orphanedCandidates = oldArtworkIdRows
              .map((row) => row.artworkId)
              .filter((id) => !newArtworkIds.has(id));

            await linkArtworksToSong(
              artworkData.map((artwork) => ({ songId: songData.id, artworkId: artwork.id })),
              trx
            );

            const orphaned = await deleteUnreferencedArtworks(orphanedCandidates, trx);

            const { relevantAlbum } = await manageAlbumsOfParsedSong(
              {
                songId: songData.id,
                artworkId: artworkData[0].id,
                songYear: updatedSong.year ?? songData.year,
                artists: artistsData,
                albumArtists: albumArtistsData,
                albumName: albumData,
                mbid: metadata.musicBrainzReleaseId || undefined
              },
              trx
            );

            await manageArtistsOfParsedSong(
              {
                artworkId: artworkData[0].id,
                songId: songData.id,
                songArtists: artistsData,
                mbid: metadata.musicBrainzArtistId || undefined
              },
              trx
            );

            await manageAlbumArtistOfParsedSong(
              { albumArtists: albumArtistsData, albumId: relevantAlbum?.id },
              trx
            );

            await manageGenresOfParsedSong(
              { artworkId: artworkData[0].id, songId: songData.id, songGenres: genresData },
              trx
            );

            return orphaned;
          });
        } catch (error) {
          await cleanupPreparedArtworks(preparedArtworks);
          throw error;
        }

        // Delete previous artwork files only when no other entity references them (shared
        // content-addressed artworks must survive updates to an individual song).
        if (deletedOrphanedArtworks.length > 0 && isArtworkAvailable) {
          await removeManagedArtworkFilesByPaths(deletedOrphanedArtworks.map((a) => a.path)).catch(
            (err) => {
              logger.warn('Failed to remove orphaned artwork files after reparsing song.', {
                err,
                songPath,
                oldArtworkPaths
              });
            }
          );
        }

        logger.debug(`Song reparsed successfully.`, {
          songPath: song?.path
        });
        sendMessageToRenderer({
          messageCode: 'SONG_REPARSE_SUCCESS',
          data: { title: songTitle }
        });

        dataUpdateEvent('songs/updatedSong', [songId]);
        dataUpdateEvent('artists/updatedArtist');
        dataUpdateEvent('albums/updatedAlbum');
        dataUpdateEvent('genres/updatedGenre');

        setTimeout(() => generatePalettes(), 1000);
        return song;
      }
    }
    return undefined;
  } catch (error) {
    logger.error('Error occurred when re-parsing the song.', { error, filePath });
    sendMessageToRenderer({ messageCode: 'SONG_REPARSE_FAILED' });
    return undefined;
  }
};

const reParseSong = (filePath: string): Promise<SongData | undefined> => {
  const songPath = removeDefaultAppProtocolFromFilePath(filePath);
  const pathKey = toPathKey(songPath);
  const existing = inFlightReparses.get(pathKey);
  if (existing) {
    return existing;
  }

  const task = runReParseSong(filePath, songPath).finally(() => {
    inFlightReparses.delete(pathKey);
  });
  inFlightReparses.set(pathKey, task);
  return task;
};

export default reParseSong;
