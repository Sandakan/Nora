import { enqueueListenBrainzItem } from '@main/db/queries/listenbrainz_queue';
import { getUserSettings } from '@main/db/queries/settings';
import { getSongById } from '@main/db/queries/songs';
import logger from '@main/logger';
import { checkIfConnectedToInternet } from '@main/main';

import type { RecordingFeedbackRequest } from '../../../types/listenbrainz_api';
import { getListenBrainzAuthData } from './auth';
import { ListenBrainzApiError, listenBrainzFetch } from './client';
import { resolveSongMbids } from './mbidLookup';

async function syncSingleSongFeedback(
  songId: number,
  score: 1 | 0 | -1,
  auth: { token: string; serverUrl: string; isOfficialServer: boolean }
): Promise<void> {
  const song = await getSongById(songId);
  if (!song) return;

  const operationType =
    score === 1 ? 'feedback_love' : score === -1 ? 'feedback_hate' : 'feedback_unlove';

  if (!checkIfConnectedToInternet()) {
    await enqueueListenBrainzItem({
      operationType,
      songId,
      recordingMbid: song.mbid ?? null,
      trackName: song.title,
      artistName: song.artists.map((a) => a.artist.name).join(', ')
    });
    return;
  }

  let recordingMbid = song.mbid ?? undefined;
  if (!recordingMbid && auth.isOfficialServer) {
    const resolved = await resolveSongMbids(songId);
    recordingMbid = resolved.recordingMbid;
  }

  if (!recordingMbid) {
    logger.debug('Skipping ListenBrainz recording feedback: no recording MBID available', {
      songId,
      title: song.title
    });
    return;
  }

  const body: RecordingFeedbackRequest = {
    recording_mbid: recordingMbid,
    score
  };

  try {
    await listenBrainzFetch('/1/feedback/recording-feedback', {
      baseUrl: auth.serverUrl,
      token: auth.token,
      method: 'POST',
      body
    });
    logger.debug('Synced recording feedback to ListenBrainz', { songId, recordingMbid, score });
  } catch (error) {
    if (error instanceof ListenBrainzApiError && error.isPermanent && !error.isRateLimited) {
      logger.warn('Permanent error sending ListenBrainz feedback', {
        status: error.status,
        songId,
        recordingMbid
      });
      return;
    }

    await enqueueListenBrainzItem({
      operationType,
      songId,
      recordingMbid,
      trackName: song.title,
      artistName: song.artists.map((a) => a.artist.name).join(', ')
    });
  }
}

export async function sendReactionDataToListenBrainz(
  result: SetSongReactionReturnValue
): Promise<void> {
  try {
    const settings = await getUserSettings();
    if (!settings.sendSongFavoritesDataToListenBrainz) return;

    const auth = await getListenBrainzAuthData();
    if (!auth) return;

    for (const songId of result.liked) {
      await syncSingleSongFeedback(songId, 1, auth);
    }
    for (const songId of result.disliked) {
      await syncSingleSongFeedback(songId, -1, auth);
    }
    for (const songId of result.neutral) {
      await syncSingleSongFeedback(songId, 0, auth);
    }
  } catch (error) {
    logger.error('Failed to sync song reactions to ListenBrainz', { error });
  }
}
