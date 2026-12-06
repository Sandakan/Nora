import { beforeEach, describe, expect, it, vi } from 'vitest';

import { enqueueListenBrainzItem } from '../../../../../src/main/db/queries/listenbrainz_queue';
import { getUserSettings } from '../../../../../src/main/db/queries/settings';
import { getSongById } from '../../../../../src/main/db/queries/songs';
import { getListenBrainzAuthData } from '../../../../../src/main/other/listenBrainz/authData';
import { isOnline, listenBrainzFetch } from '../../../../../src/main/other/listenBrainz/client';
import { buildListenTrackMetadata } from '../../../../../src/main/other/listenBrainz/payloadBuilder';
import { submitListen } from '../../../../../src/main/other/listenBrainz/submitListen';

vi.mock('../../../../../src/main/logger', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}));
vi.mock('../../../../../src/main/db/queries/settings', () => ({
  getUserSettings: vi.fn()
}));
vi.mock('../../../../../src/main/db/queries/songs', () => ({
  getSongById: vi.fn()
}));
vi.mock('../../../../../src/main/db/queries/listenbrainz_queue', () => ({
  enqueueListenBrainzItem: vi.fn().mockResolvedValue(true)
}));
vi.mock('../../../../../src/main/other/listenBrainz/authData', () => ({
  getListenBrainzAuthData: vi.fn()
}));
vi.mock('../../../../../src/main/other/listenBrainz/client', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('../../../../../src/main/other/listenBrainz/client')
  >();
  return {
    ...actual,
    isOnline: vi.fn().mockReturnValue(true),
    listenBrainzFetch: vi.fn()
  };
});

describe('ListenBrainz submitListen & payloadBuilder', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getUserSettings).mockResolvedValue({
      sendSongScrobblingDataToListenBrainz: true
    } as never);
    vi.mocked(getListenBrainzAuthData).mockResolvedValue({
      token: 'tok',
      username: 'alice',
      serverUrl: 'https://api.listenbrainz.org',
      isOfficialServer: true
    });
    vi.mocked(isOnline).mockReturnValue(true);
  });

  it('builds rich track_metadata with MBIDs, ISRC, duration_ms, and client info', () => {
    const meta = buildListenTrackMetadata({
      trackName: 'Track A',
      artistName: 'Artist A, Artist B',
      releaseName: 'Album A',
      recordingMbid: 'rec-mbid',
      artistMbids: ['art-1', 'art-2'],
      releaseMbid: 'rel-mbid',
      isrc: 'USRC17607839',
      durationSecs: 215.4,
      trackNumber: 3,
      discNumber: 1
    });

    expect(meta).toEqual({
      artist_name: 'Artist A, Artist B',
      track_name: 'Track A',
      release_name: 'Album A',
      additional_info: expect.objectContaining({
        recording_mbid: 'rec-mbid',
        artist_mbids: ['art-1', 'art-2'],
        release_mbid: 'rel-mbid',
        isrc: 'USRC17607839',
        duration_ms: 215400,
        tracknumber: 3,
        discnumber: 1,
        media_player: 'Nora',
        submission_client: 'Nora'
      })
    });
  });

  it('submits non-library songs directly using AudioPlayerData tags', async () => {
    vi.mocked(listenBrainzFetch).mockResolvedValue({ status: 'ok' });

    await submitListen(
      {
        songId: -1,
        title: 'External Song',
        artists: [{ artistId: -1, name: 'External Artist' }],
        album: { albumId: -1, name: 'External Album' },
        duration: 180,
        path: 'C:\\Downloads\\song.mp3',
        isAFavorite: false,
        isKnownSource: false,
        isBlacklisted: false
      },
      1700000000
    );

    expect(getSongById).not.toHaveBeenCalled();
    expect(listenBrainzFetch).toHaveBeenCalledWith(
      '/1/submit-listens',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          listen_type: 'single',
          payload: [
            expect.objectContaining({
              listened_at: 1700000000,
              track_metadata: expect.objectContaining({
                track_name: 'External Song',
                artist_name: 'External Artist',
                release_name: 'External Album'
              })
            })
          ]
        })
      })
    );
  });

  it('queues listens into PGlite when offline', async () => {
    vi.mocked(isOnline).mockReturnValue(false);

    await submitListen(
      {
        songId: -1,
        title: 'Offline Song',
        artists: [{ artistId: -1, name: 'Offline Artist' }],
        duration: 200,
        path: 'C:\\music\\offline.mp3',
        isAFavorite: false,
        isKnownSource: false,
        isBlacklisted: false
      },
      1700000500
    );

    expect(listenBrainzFetch).not.toHaveBeenCalled();
    expect(enqueueListenBrainzItem).toHaveBeenCalledWith(
      expect.objectContaining({
        operationType: 'listen',
        listenedAt: 1700000500,
        trackName: 'Offline Song',
        artistName: 'Offline Artist'
      })
    );
  });
});
