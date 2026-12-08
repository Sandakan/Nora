import { getUserSettings } from '@main/db/queries/settings';
import { getSongById } from '@main/db/queries/songs';
import logger from '@main/logger';

import type { SubmitListensRequest } from '../../../types/listenbrainz_api';
import { getListenBrainzAuthData } from './authData';
import { isOnline, listenBrainzFetch } from './client';
import {
  buildListenTrackMetadata,
  extractArtistNameFromAudioPlayerData,
  type ListenMetadataInput
} from './payloadBuilder';

export async function sendNowPlayingToListenBrainz(songData: AudioPlayerData): Promise<void> {
  try {
    if (!isOnline()) return;

    const settings = await getUserSettings();
    if (!settings.sendNowPlayingSongDataToListenBrainz) return;

    const auth = await getListenBrainzAuthData();
    if (!auth) return;

    let metaInput: ListenMetadataInput | null = null;

    if (songData.isKnownSource && songData.songId > 0) {
      const dbSong = await getSongById(songData.songId);
      if (dbSong) {
        const artistMbids = dbSong.artists
          .map((a) => a.artist.mbid)
          .filter((mbid): mbid is string => Boolean(mbid));

        metaInput = {
          trackName: dbSong.title,
          artistName:
            dbSong.artists
              .map((a) => a.artist.name.trim())
              .filter(Boolean)
              .join(', ') || extractArtistNameFromAudioPlayerData(songData),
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

    if (!metaInput) {
      const trackName = songData.title?.trim();
      if (!trackName) return;
      metaInput = {
        trackName,
        artistName: extractArtistNameFromAudioPlayerData(songData),
        releaseName: songData.album?.name,
        durationSecs: songData.duration
      };
    }

    const body: SubmitListensRequest = {
      listen_type: 'playing_now',
      payload: [
        {
          track_metadata: buildListenTrackMetadata(metaInput)
        }
      ]
    };

    await listenBrainzFetch('/1/submit-listens', {
      baseUrl: auth.serverUrl,
      token: auth.token,
      method: 'POST',
      body
    });

    logger.debug('Sent Now Playing to ListenBrainz', {
      trackName: metaInput.trackName,
      artistName: metaInput.artistName
    });
  } catch (error) {
    logger.debug('Failed to send Now Playing to ListenBrainz', { error });
  }
}
