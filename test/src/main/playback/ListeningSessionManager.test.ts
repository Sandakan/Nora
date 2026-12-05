import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import updateSongListeningData from '../../../../src/main/core/updateSongListeningData';
import { setDiscordRpcActivity } from '../../../../src/main/other/discordRPC';
import { ListeningSessionManager } from '../../../../src/main/playback/ListeningSessionManager';

vi.mock('../../../../src/main/core/updateSongListeningData', () => ({
  default: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../../../src/main/other/discordRPC', () => ({
  setDiscordRpcActivity: vi.fn()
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
  isAFavorite: false,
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
});
