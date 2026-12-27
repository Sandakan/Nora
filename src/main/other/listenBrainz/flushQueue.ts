import {
  claimPendingFeedbackBatch,
  claimPendingListenBatch,
  markItemsFailed,
  markItemsPermanentFailed,
  markItemsSent,
  resetStuckSending
} from '@main/db/queries/listenbrainz_queue';
import logger from '@main/logger';
import { checkIfConnectedToInternet } from '@main/main';

import type {
  RecordingFeedbackRequest,
  SubmitListensRequest
} from '../../../types/listenbrainz_api';
import { getListenBrainzAuthData } from './auth';
import { ListenBrainzApiError, listenBrainzFetch } from './client';
import { IMPORT_BATCH_SIZE } from './constants';
import { resolveSongMbids } from './mbidLookup';
import { buildListenTrackMetadata } from './payloadBuilder';

let isFlushing = false;

export async function flushListenBrainzQueue(): Promise<void> {
  if (isFlushing) return;
  if (!checkIfConnectedToInternet()) return;

  isFlushing = true;

  try {
    const auth = await getListenBrainzAuthData();
    if (!auth) {
      logger.debug('ListenBrainz queue flush skipped: not connected.');
      return;
    }

    await resetStuckSending();

    // 1. Flush pending listens in batches via listen_type: 'import'
    while (checkIfConnectedToInternet()) {
      const batch = await claimPendingListenBatch(IMPORT_BATCH_SIZE);
      if (batch.length === 0) break;

      const validItems = batch.filter(
        (item) => item.listenedAt !== null && item.trackName && item.artistName
      );
      const invalidIds = batch
        .filter((item) => item.listenedAt === null || !item.trackName || !item.artistName)
        .map((item) => item.id);

      if (invalidIds.length > 0) {
        await markItemsPermanentFailed(invalidIds, 'Missing required listen metadata or timestamp');
      }

      if (validItems.length === 0) continue;

      const body: SubmitListensRequest = {
        listen_type: 'import',
        payload: validItems.map((item) => ({
          listened_at: item.listenedAt!,
          track_metadata: buildListenTrackMetadata({
            trackName: item.trackName!,
            artistName: item.artistName!,
            releaseName: item.releaseName,
            recordingMbid: item.recordingMbid,
            artistMbids: item.artistMbids,
            releaseMbid: item.releaseMbid,
            isrc: item.isrc,
            durationMs: item.durationMs,
            trackNumber: item.trackNumber,
            discNumber: item.discNumber
          })
        }))
      };

      const validIds = validItems.map((item) => item.id);

      try {
        await listenBrainzFetch('/1/submit-listens', {
          baseUrl: auth.serverUrl,
          token: auth.token,
          method: 'POST',
          body
        });
        await markItemsSent(validIds);
        logger.info('Flushed ListenBrainz listen batch', { count: validIds.length });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (error instanceof ListenBrainzApiError && error.isPermanent && !error.isRateLimited) {
          if (error.status === 401) {
            await markItemsFailed(validIds, message);
            logger.warn('ListenBrainz token unauthorized during queue flush; pausing.');
            return;
          }
          await markItemsPermanentFailed(validIds, message);
        } else {
          await markItemsFailed(validIds, message);
          return;
        }
      }
    }

    // 2. Flush pending recording feedback items
    while (checkIfConnectedToInternet()) {
      const feedbackBatch = await claimPendingFeedbackBatch(20);
      if (feedbackBatch.length === 0) break;

      for (const item of feedbackBatch) {
        if (!checkIfConnectedToInternet()) {
          await markItemsFailed([item.id], 'Network disconnected during flush');
          return;
        }

        let recordingMbid = item.recordingMbid ?? undefined;
        if (!recordingMbid && item.songId && auth.isOfficialServer) {
          const resolved = await resolveSongMbids(item.songId);
          recordingMbid = resolved.recordingMbid;
        }

        if (!recordingMbid) {
          await markItemsPermanentFailed([item.id], 'No recording MBID available for feedback');
          continue;
        }

        const score: 1 | 0 | -1 =
          item.operationType === 'feedback_love'
            ? 1
            : item.operationType === 'feedback_hate'
              ? -1
              : 0;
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
          await markItemsSent([item.id]);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (error instanceof ListenBrainzApiError && error.isPermanent && !error.isRateLimited) {
            if (error.status === 401) {
              await markItemsFailed([item.id], message);
              return;
            }
            await markItemsPermanentFailed([item.id], message);
          } else {
            await markItemsFailed([item.id], message);
            return;
          }
        }
      }
    }
  } catch (error) {
    logger.error('ListenBrainz queue flush failed unexpectedly', { error });
  } finally {
    isFlushing = false;
  }
}
