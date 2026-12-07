import { db } from '@main/db/db';
import { updateAlbumMbid } from '@main/db/queries/albums';
import { updateArtistMbid } from '@main/db/queries/artists';
import { getSongById, updateSongMbid } from '@main/db/queries/songs';
import logger from '@main/logger';
import { checkIfConnectedToInternet } from '@main/main';

import type { MetadataLookupResponse } from '../../../types/listenbrainz_api';
import { getListenBrainzAuthData } from './auth';
import { listenBrainzFetch } from './client';
import { MBID_NEGATIVE_CACHE_TTL_MS } from './constants';

export interface ResolvedSongMbids {
  recordingMbid?: string;
  artistMbids?: string[];
  releaseMbid?: string;
}

const negativeLookupCache = new Map<number, number>();
const inFlightLookups = new Map<number, Promise<ResolvedSongMbids>>();

export function clearNegativeMbidCache(): void {
  negativeLookupCache.clear();
}

export function resolveSongMbids(songId: number): Promise<ResolvedSongMbids> {
  const existing = inFlightLookups.get(songId);
  if (existing) return existing;

  const promise = resolveSongMbidsInternal(songId).finally(() => {
    inFlightLookups.delete(songId);
  });
  inFlightLookups.set(songId, promise);
  return promise;
}

async function resolveSongMbidsInternal(songId: number): Promise<ResolvedSongMbids> {
  const song = await getSongById(songId);
  if (!song) return {};

  const existingArtistMbids = song.artists
    .map((a) => a.artist.mbid)
    .filter((mbid): mbid is string => Boolean(mbid));
  const existingReleaseMbid = song.albums[0]?.album.mbid ?? undefined;

  if (song.mbid) {
    return {
      recordingMbid: song.mbid,
      artistMbids: existingArtistMbids.length > 0 ? existingArtistMbids : undefined,
      releaseMbid: existingReleaseMbid
    };
  }

  const cachedMissAt = negativeLookupCache.get(songId);
  if (cachedMissAt && Date.now() - cachedMissAt < MBID_NEGATIVE_CACHE_TTL_MS) {
    return {};
  }

  if (!checkIfConnectedToInternet()) return {};

  const auth = await getListenBrainzAuthData();
  if (!auth || !auth.isOfficialServer) return {};

  const artistName = song.artists
    .map((a) => a.artist.name)
    .join(', ')
    .trim();
  const trackName = song.title.trim();
  const releaseName = song.albums[0]?.album.title?.trim();

  if (!artistName || !trackName) return {};

  try {
    const result = await listenBrainzFetch<MetadataLookupResponse>('/1/metadata/lookup/', {
      baseUrl: auth.serverUrl,
      token: auth.token,
      method: 'GET',
      query: {
        artist_name: artistName,
        recording_name: trackName,
        release_name: releaseName
      }
    });

    if (!result.recording_mbid) {
      negativeLookupCache.set(songId, Date.now());
      return {};
    }

    await db.transaction(async (trx) => {
      await updateSongMbid(songId, result.recording_mbid!, trx);

      if (
        result.artist_mbids &&
        result.artist_mbids.length === 1 &&
        song.artists.length === 1 &&
        !song.artists[0].artist.mbid
      ) {
        await updateArtistMbid(song.artists[0].artist.id, result.artist_mbids[0], trx);
      }

      if (result.release_mbid && song.albums[0] && !song.albums[0].album.mbid) {
        await updateAlbumMbid(song.albums[0].album.id, result.release_mbid, trx);
      }
    });

    logger.debug('Resolved and persisted MBIDs for song', {
      songId,
      recordingMbid: result.recording_mbid
    });

    return {
      recordingMbid: result.recording_mbid,
      artistMbids:
        result.artist_mbids && result.artist_mbids.length > 0
          ? result.artist_mbids
          : existingArtistMbids.length > 0
            ? existingArtistMbids
            : undefined,
      releaseMbid: result.release_mbid ?? existingReleaseMbid
    };
  } catch (error) {
    logger.debug('MBID lookup failed for song', { songId, error });
    return {};
  }
}
