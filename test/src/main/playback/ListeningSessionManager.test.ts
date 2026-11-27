import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ListeningSessionManager } from '../../../../src/main/playback/ListeningSessionManager';
import updateSongListeningData from '../../../../src/main/core/updateSongListeningData';
import { setDiscordRpcActivity } from '../../../../src/main/other/discordRPC';
import scrobbleSong from '../../../../src/main/other/lastFm/scrobbleSong';
import sendNowPlayingSongDataToLastFM from '../../../../src/main/other/lastFm/sendNowPlayingSongDataToLastFM';

vi.mock('../../../../src/main/core/updateSongListeningData', () => ({
  default: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../../../src/main/other/discordRPC', () => ({
  setDiscordRpcActivity: vi.fn()
}));
vi.mock('../../../../src/main/other/lastFm/scrobbleSong', () => ({
  default: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../../../src/main/other/lastFm/sendNowPlayingSongDataToLastFM', () => ({
  default: vi.fn().mockResolvedValue(undefined)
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

  it('records LISTEN when stopped after 10% and scrobbles at 50% for tracks > 30s', () => {
    const manager = new ListeningSessionManager();
    manager.startSession(makeSong({ duration: 100 }), { isPlaying: true });

    vi.advanceTimersByTime(2500);
    expect(sendNowPlayingSongDataToLastFM).toHaveBeenCalledWith(42);

    vi.advanceTimersByTime(50000); // 52.5s total (> 50%)
    expect(scrobbleSong).toHaveBeenCalledTimes(1);

    manager.stopCurrentSession(false);
    expect(updateSongListeningData).toHaveBeenCalledWith(42, 'LISTEN', expect.any(Number), false);
  });

  it('pauses elapsed accumulation when paused and records SEEK events', () => {
    const manager = new ListeningSessionManager();
    manager.startSession(makeSong({ duration: 100 }), { isPlaying: true });

    vi.advanceTimersByTime(5000);
    manager.onPause(5);
    vi.advanceTimersByTime(60000); // paused: should not accumulate
    expect(scrobbleSong).not.toHaveBeenCalled();

    manager.onSeek(25);
    expect(updateSongListeningData).toHaveBeenCalledWith(42, 'SEEK', 25);
    expect(setDiscordRpcActivity).toHaveBeenCalled();

    manager.stopCurrentSession(false);
    expect(updateSongListeningData).toHaveBeenCalledWith(42, 'SKIP', 1);
  });
});
