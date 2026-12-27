import { enqueueListenBrainzItem } from '@main/db/queries/listenbrainz_queue';
import { getUserSettings } from '@main/db/queries/settings';
import { getSongById } from '@main/db/queries/songs';
import logger from '@main/logger';

import type { SubmitListensRequest } from '../../../types/listenbrainz_api';
import { getListenBrainzAuthData } from './authData';
import { isOnline, ListenBrainzApiError, listenBrainzFetch } from './client';
import {
  buildListenTrackMetadata,
  extractArtistNameFromAudioPlayerData,
  type ListenMetadataInput
} from './payloadBuilder';

async function resolveMetadataInput(
  songData: AudioPlayerData
): Promise<ListenMetadataInput | null> {
  if (songData.isKnownSource && songData.songId > 0) {
    const dbSong = await getSongById(songData.songId);
    if (dbSong) {
      const artistName =
        dbSong.artists
          .map((a) => a.artist.name.trim())
          .filter(Boolean)
          .join(', ') || extractArtistNameFromAudioPlayerData(songData);

      const artistMbids = dbSong.artists
        .map((a) => a.artist.mbid)
        .filter((mbid): mbid is string => Boolean(mbid));

      return {
        trackName: dbSong.title,
        artistName,
        releaseName: dbSong.albums[0]?.album.title ?? songData.album?.name,
        recordingMbid: dbSong.mbid,
        artistMbids: artistMbids.length > 0 ? artistMbids : undefined,
        releaseMbid: dbSong.albums[0]?.album.mbid,
        isrc: dbSong.isrc,
        durationSecs: dbSong.duration || songData.duration,
        trackNumber: dbSong.trackNumber,
        discNumber: dbSong.diskNumber
      };
    }
  }

  const trackName = songData.title?.trim();
  if (!trackName) return null;

  return {
    trackName,
    artistName: extractArtistNameFromAudioPlayerData(songData),
    releaseName: songData.album?.name,
    durationSecs: songData.duration
  };
}

export async function submitListen(
  songData: AudioPlayerData,
  listenedAtSecs: number
): Promise<void> {
  try {
    const settings = await getUserSettings();
    if (!settings.sendSongScrobblingDataToListenBrainz) return;

    const auth = await getListenBrainzAuthData();
    if (!auth) return;

    const metaInput = await resolveMetadataInput(songData);
    if (!metaInput) return;

    const enqueue = () =>
      enqueueListenBrainzItem({
        operationType: 'listen',
        songId: songData.isKnownSource && songData.songId > 0 ? songData.songId : null,
        listenedAt: listenedAtSecs,
        trackName: metaInput.trackName,
        artistName: metaInput.artistName,
        releaseName: metaInput.releaseName ?? null,
        recordingMbid: metaInput.recordingMbid ?? null,
        artistMbids: metaInput.artistMbids ?? null,
        releaseMbid: metaInput.releaseMbid ?? null,
        isrc: metaInput.isrc ?? null,
        durationMs: metaInput.durationSecs ? Math.round(metaInput.durationSecs * 1000) : null,
        trackNumber: metaInput.trackNumber ?? null,
        discNumber: metaInput.discNumber ?? null
      });

    if (!isOnline()) {
      await enqueue();
      logger.debug('Offline: queued ListenBrainz listen', { trackName: metaInput.trackName });
      return;
    }

    const payload: SubmitListensRequest = {
      listen_type: 'single',
      payload: [
        {
          listened_at: listenedAtSecs,
          track_metadata: buildListenTrackMetadata(metaInput)
        }
      ]
    };

    try {
      await listenBrainzFetch('/1/submit-listens', {
        baseUrl: auth.serverUrl,
        token: auth.token,
        method: 'POST',
        body: payload
      });
      logger.info('Submitted listen to ListenBrainz', {
        trackName: metaInput.trackName,
        artistName: metaInput.artistName
      });
    } catch (error) {
      if (error instanceof ListenBrainzApiError && error.isPermanent && !error.isRateLimited) {
        logger.error('Permanent error submitting listen to ListenBrainz', {
          status: error.status,
          trackName: metaInput.trackName
        });
        return;
      }

      await enqueue();
      logger.warn('Transient error submitting listen; queued for retry', {
        trackName: metaInput.trackName,
        error
      });
    }
  } catch (error) {
    logger.error('Unexpected error in submitListen', { error });
  }
}
