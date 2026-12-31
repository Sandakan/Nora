import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import updateSongListeningData from '../../../../src/main/core/updateSongListeningData';
import {
  clearDiscordRpcActivity,
  setDiscordRpcActivity
} from '../../../../src/main/other/discordRPC';
import { sendNowPlayingToListenBrainz } from '../../../../src/main/other/listenBrainz/sendNowPlaying';
import { submitListen } from '../../../../src/main/other/listenBrainz/submitListen';
import { ListeningSessionManager } from '../../../../src/main/playback/ListeningSessionManager';

vi.mock('../../../../src/main/core/updateSongListeningData', () => ({
  default: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../../../src/main/other/discordRPC', () => ({
  clearDiscordRpcActivity: vi.fn(),
  setDiscordRpcActivity: vi.fn()
}));
vi.mock('../../../../src/main/other/listenBrainz/sendNowPlaying', () => ({
  sendNowPlayingToListenBrainz: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../../../src/main/other/listenBrainz/submitListen', () => ({
  submitListen: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../../../src/main/logger', () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn()
  }
}));

const makeSong = (overrides: Partial<AudioPlayerData> = {}): AudioPlayerData => ({
  songId: 42,
  title: 'Test Track',
  artists: [{ artistId: 1, name: 'Test Artist' }],
  duration: 100,
  path: 'C:\\music\\test.mp3',
  reaction: 'neutral',
  isKnownSource: true,
  isBlacklisted: false,
  ...overrides
});

describe('ListeningSessionManager', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('records SKIP when stopped before 10% of duration', () => {
    const manager = new ListeningSessionManager();
    manager.startSession(makeSong({ duration: 100 }), { isPlaying: true });

    vi.advanceTimersByTime(5000); // 5%
    manager.stopCurrentSession(false);

    expect(updateSongListeningData).toHaveBeenCalledWith(42, 'SKIP', 1);
  });

  it('records LISTEN when stopped after 10% of duration', () => {
    const manager = new ListeningSessionManager();
    manager.startSession(makeSong({ duration: 100 }), { isPlaying: true });

    vi.advanceTimersByTime(52500); // 52.5%
    manager.stopCurrentSession(false);

    expect(updateSongListeningData).toHaveBeenCalledWith(42, 'LISTEN', expect.any(Number), false);
  });

  it('pauses elapsed accumulation when paused and records SEEK events', () => {
    const manager = new ListeningSessionManager();
    manager.startSession(makeSong({ duration: 100 }), { isPlaying: true });

    vi.advanceTimersByTime(5000);
    manager.onPause(5);
    vi.advanceTimersByTime(60000); // paused: should not accumulate

    manager.onSeek(25);
    expect(updateSongListeningData).toHaveBeenCalledWith(42, 'SEEK', 25);
    expect(setDiscordRpcActivity).toHaveBeenCalled();

    manager.stopCurrentSession(false);
    expect(updateSongListeningData).toHaveBeenCalledWith(42, 'SKIP', 1);
    expect(clearDiscordRpcActivity).toHaveBeenCalled();
  });

  it('sends album, year and artist status to Discord', () => {
    const manager = new ListeningSessionManager();
    manager.startSession(
      makeSong({ album: { albumId: 7, name: 'Test Album' }, year: 1987, duration: 100 }),
      { isPlaying: true }
    );

    expect(setDiscordRpcActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        details: 'Test Track',
        state: 'Test Artist • Test Album (1987)',
        largeImageText: 'Test Album (1987)',
        statusDisplayType: 1,
        startTimestamp: expect.any(Number),
        endTimestamp: expect.any(Number)
      })
    );
  });

  it('omits album info and timestamps when unavailable or paused', () => {
    const manager = new ListeningSessionManager();
    manager.startSession(makeSong(), { isPlaying: false });

    const activity = vi.mocked(setDiscordRpcActivity).mock.calls[0][0];
    expect(activity.state).toBe('Test Artist');
    expect(activity.largeImageText).toBeUndefined();
    expect(activity.startTimestamp).toBeUndefined();
  });

  it('dispatches ListenBrainz Now Playing after 2.5s and submits listen at 50% (or 4m max)', () => {
    const manager = new ListeningSessionManager();
    const song = makeSong({ duration: 100 });
    manager.startSession(song, { isPlaying: true });

    vi.advanceTimersByTime(2500);
    expect(sendNowPlayingToListenBrainz).toHaveBeenCalledWith(song);
    expect(submitListen).not.toHaveBeenCalled();

    vi.advanceTimersByTime(47500); // total 50s = 50%
    expect(submitListen).toHaveBeenCalledTimes(1);
    expect(submitListen).toHaveBeenCalledWith(song, expect.any(Number));
  });

  it('caps ListenBrainz scrobble threshold at 4 minutes for long tracks and skips tracks under 30s', () => {
    const manager = new ListeningSessionManager();
    const longSong = makeSong({ songId: 77, duration: 600 });
    manager.startSession(longSong, { isPlaying: true });

    vi.advanceTimersByTime(240000); // 4 minutes (< 50% of 600s)
    expect(submitListen).toHaveBeenCalledWith(longSong, expect.any(Number));

    vi.clearAllMocks();
    const shortSong = makeSong({ songId: 88, duration: 20 });
    manager.startSession(shortSong, { isPlaying: true });
    vi.advanceTimersByTime(20000);
    manager.stopCurrentSession(true);
    expect(submitListen).not.toHaveBeenCalled();
  });

  it('scrobbles non-library songs using parsed metadata', () => {
    const manager = new ListeningSessionManager();
    const externalSong = makeSong({ songId: -1, isKnownSource: false, duration: 100 });
    manager.startSession(externalSong, { isPlaying: true });

    vi.advanceTimersByTime(50000);
    expect(submitListen).toHaveBeenCalledWith(externalSong, expect.any(Number));
  });
});
