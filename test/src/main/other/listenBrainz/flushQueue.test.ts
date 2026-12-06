import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  claimPendingFeedbackBatch,
  claimPendingListenBatch,
  markItemsFailed,
  markItemsPermanentFailed,
  markItemsSent,
  resetStuckSending
} from '../../../../../src/main/db/queries/listenbrainz_queue';
import { checkIfConnectedToInternet } from '../../../../../src/main/main';
import { getListenBrainzAuthData } from '../../../../../src/main/other/listenBrainz/auth';
import { listenBrainzFetch } from '../../../../../src/main/other/listenBrainz/client';
import { flushListenBrainzQueue } from '../../../../../src/main/other/listenBrainz/flushQueue';
import { resolveSongMbids } from '../../../../../src/main/other/listenBrainz/mbidLookup';

vi.mock('../../../../../src/main/logger', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}));
vi.mock('../../../../../src/main/db/queries/listenbrainz_queue', () => ({
  claimPendingListenBatch: vi.fn(),
  claimPendingFeedbackBatch: vi.fn(),
  markItemsSent: vi.fn().mockResolvedValue(undefined),
  markItemsFailed: vi.fn().mockResolvedValue(undefined),
  markItemsPermanentFailed: vi.fn().mockResolvedValue(undefined),
  resetStuckSending: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../../../../src/main/main', () => ({
  checkIfConnectedToInternet: vi.fn().mockReturnValue(true)
}));
vi.mock('../../../../../src/main/other/listenBrainz/auth', () => ({
  getListenBrainzAuthData: vi.fn()
}));
vi.mock('../../../../../src/main/other/listenBrainz/mbidLookup', () => ({
  resolveSongMbids: vi.fn()
}));
vi.mock('../../../../../src/main/other/listenBrainz/client', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('../../../../../src/main/other/listenBrainz/client')
  >();
  return {
    ...actual,
    listenBrainzFetch: vi.fn()
  };
});

describe('flushListenBrainzQueue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkIfConnectedToInternet).mockReturnValue(true);
    vi.mocked(getListenBrainzAuthData).mockResolvedValue({
      token: 'tok',
      username: 'alice',
      serverUrl: 'https://api.listenbrainz.org',
      isOfficialServer: true
    });
  });

  it('flushes queued listens as a single import batch and flushes feedback items', async () => {
    vi.mocked(claimPendingListenBatch)
      .mockResolvedValueOnce([
        {
          id: 1,
          operationType: 'listen',
          status: 'sending',
          songId: 10,
          listenedAt: 1700000100,
          trackName: 'Song 1',
          artistName: 'Artist 1',
          releaseName: 'Album 1',
          recordingMbid: 'mbid-1',
          artistMbids: null,
          releaseMbid: null,
          isrc: null,
          durationMs: 200000,
          trackNumber: 1,
          discNumber: 1,
          retryCount: 0,
          lastError: null,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: 2,
          operationType: 'listen',
          status: 'sending',
          songId: 11,
          listenedAt: 1700000300,
          trackName: 'Song 2',
          artistName: 'Artist 2',
          releaseName: null,
          recordingMbid: null,
          artistMbids: null,
          releaseMbid: null,
          isrc: null,
          durationMs: null,
          trackNumber: null,
          discNumber: null,
          retryCount: 0,
          lastError: null,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ])
      .mockResolvedValueOnce([]);

    vi.mocked(claimPendingFeedbackBatch)
      .mockResolvedValueOnce([
        {
          id: 3,
          operationType: 'feedback_love',
          status: 'sending',
          songId: 10,
          listenedAt: null,
          trackName: 'Song 1',
          artistName: 'Artist 1',
          releaseName: null,
          recordingMbid: null,
          artistMbids: null,
          releaseMbid: null,
          isrc: null,
          durationMs: null,
          trackNumber: null,
          discNumber: null,
          retryCount: 0,
          lastError: null,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ])
      .mockResolvedValueOnce([]);

    vi.mocked(resolveSongMbids).mockResolvedValue({ recordingMbid: 'resolved-mbid-10' });
    vi.mocked(listenBrainzFetch).mockResolvedValue({ status: 'ok' });

    await flushListenBrainzQueue();

    expect(resetStuckSending).toHaveBeenCalledTimes(1);
    expect(listenBrainzFetch).toHaveBeenCalledWith(
      '/1/submit-listens',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          listen_type: 'import',
          payload: expect.arrayContaining([
            expect.objectContaining({ listened_at: 1700000100 }),
            expect.objectContaining({ listened_at: 1700000300 })
          ])
        })
      })
    );
    expect(markItemsSent).toHaveBeenCalledWith([1, 2]);

    expect(listenBrainzFetch).toHaveBeenCalledWith(
      '/1/feedback/recording-feedback',
      expect.objectContaining({
        method: 'POST',
        body: { recording_mbid: 'resolved-mbid-10', score: 1 }
      })
    );
    expect(markItemsSent).toHaveBeenCalledWith([3]);
    expect(markItemsFailed).not.toHaveBeenCalled();
    expect(markItemsPermanentFailed).not.toHaveBeenCalled();
  });
});
