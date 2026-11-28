import { beforeEach, describe, expect, it, vi } from 'vitest';

const engineCallbacks: Record<string, ((...args: unknown[]) => void) | undefined> = {};

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  app: { getPath: () => 'C:\\tmp' }
}));

vi.mock('../../../../src/main/db/db', () => ({
  db: {}
}));

vi.mock('../../../../src/main/fs/resolveFilePaths', () => ({
  removeDefaultAppProtocolFromFilePath: (p: string) =>
    p.replace(/^nora:[/\\]+localfiles[/\\]+/i, '').split('?')[0]
}));

vi.mock('../../../../src/main/core/audioEngine', () => ({
  default: {
    load: vi.fn().mockResolvedValue({ durationSecs: 180, sampleRate: 44100, channels: 2 }),
    preload: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(),
    seek: vi.fn(),
    setVolume: vi.fn(),
    setVolumeWithRamp: vi.fn(),
    getPosition: vi.fn().mockReturnValue(12),
    getDuration: vi.fn().mockReturnValue(180),
    setDevice: vi.fn(),
    setPlaybackRate: vi.fn(),
    setEqGains: vi.fn(),
    setPlaybackStatus: vi.fn(),
    onEnded: vi.fn((cb) => {
      engineCallbacks.ended = cb;
    }),
    onTransitioned: vi.fn((cb) => {
      engineCallbacks.transitioned = cb;
    }),
    onError: vi.fn((cb) => {
      engineCallbacks.error = cb;
    }),
    onTick: vi.fn((cb) => {
      engineCallbacks.tick = cb;
    }),
    onDevicesChanged: vi.fn((cb) => {
      engineCallbacks.devices = cb;
    })
  }
}));

vi.mock('../../../../src/main/core/sendAudioData', () => ({
  default: vi.fn(async (songId: number) => ({
    songId,
    title: `Song ${songId}`,
    artists: [{ artistId: 1, name: 'Artist' }],
    duration: 180,
    path: `nora://localfiles/C:/music/${songId}.mp3`,
    isAFavorite: false,
    isKnownSource: true,
    isBlacklisted: false
  })),
  recordSongPlayback: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('../../../../src/main/core/sendAudioDataFromPath', () => ({
  default: vi.fn(async (filePath: string) => ({
    songId: 999,
    title: 'External Song',
    duration: 120,
    path: filePath,
    isAFavorite: false,
    isKnownSource: false,
    isBlacklisted: false
  }))
}));

vi.mock('../../../../src/main/db/queries/playback', () => ({
  getPlaybackPreferences: vi.fn().mockResolvedValue({
    id: 1,
    volume: 65,
    isMuted: false,
    repeatMode: 'false',
    isShuffling: false,
    playbackRate: 1.0,
    selectedAudioDevice: ''
  }),
  getPlaybackSession: vi.fn().mockResolvedValue({
    id: 1,
    currentSongId: 10,
    stoppedPosition: 25
  }),
  getPlaybackQueue: vi.fn().mockResolvedValue({
    id: 1,
    position: 0,
    songIds: [10, 20, 30],
    queueBeforeShuffle: null,
    metadata: { queueType: 'songs' }
  }),
  updatePlaybackPreferences: vi.fn().mockResolvedValue(undefined),
  updatePlaybackSession: vi.fn().mockResolvedValue(undefined),
  updatePlaybackQueue: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('../../../../src/main/db/queries/userPreferences', () => ({
  getUserEqualizerPreset: vi.fn().mockResolvedValue(null)
}));

vi.mock('../../../../src/main/db/queries/settings', () => ({
  getUserSettings: vi.fn().mockResolvedValue({ enableSmartAutoPlay: false })
}));

vi.mock('../../../../src/main/db/queries/songs', () => ({
  getAllSongs: vi.fn().mockResolvedValue({ data: [] })
}));

vi.mock('../../../../src/main/recommendations/recommendationEngine', () => ({
  getSongRadioQueue: vi.fn().mockResolvedValue([])
}));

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

import audioEngine from '../../../../src/main/core/audioEngine';
import { PlaybackService } from '../../../../src/main/playback/PlaybackService';

describe('PlaybackService', () => {
  let service: PlaybackService;
  let sentEvents: Array<{ channel: string; payload: unknown }>;

  beforeEach(async () => {
    vi.clearAllMocks();
    sentEvents = [];
    service = new PlaybackService();
    service.configure({
      sendToRenderer: (channel, payload) => {
        sentEvents.push({ channel, payload });
      }
    });
    await service.initialize();
  });

  it('hydrates preferences, queue, and restores paused session song at stoppedPosition', () => {
    const state = service.getStateSnapshot();
    expect(state.volume).toBe(65);
    expect(state.isPlaying).toBe(false);
    expect(state.currentSong?.songId).toBe(10);
    expect(state.position).toBe(25);
    expect(audioEngine.seek).toHaveBeenCalledWith(25);
    expect(audioEngine.preload).toHaveBeenCalled();
  });

  it('gates 100ms positionTick IPC events on renderer visibility', () => {
    sentEvents = [];
    service.setRendererVisible(false);
    engineCallbacks.tick?.({ position: 30, timestampMs: 1000, isPlaying: true });
    expect(sentEvents.filter((e) => e.channel === 'playback/positionTick')).toHaveLength(0);

    service.setRendererVisible(true);
    const ticks = sentEvents.filter((e) => e.channel === 'playback/positionTick');
    expect(ticks.length).toBeGreaterThanOrEqual(1);
    expect((ticks[ticks.length - 1].payload as { position: number }).position).toBe(30);
  });

  it('advances queue on track end and preloads next track', async () => {
    await service.playSong(10, true);
    vi.clearAllMocks();

    await engineCallbacks.ended?.();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(service.queue.currentSongId).toBe(20);
    expect(audioEngine.load).toHaveBeenCalled();
  });

  it('keeps playback active and does not reload with autoPlay=false on gapless transition', async () => {
    await service.playSong(10, true);
    await new Promise((resolve) => setTimeout(resolve, 10));
    vi.clearAllMocks();

    await engineCallbacks.transitioned?.('C:/music/20.mp3');
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(service.queue.currentSongId).toBe(20);
    expect(service.getStateSnapshot().isPlaying).toBe(true);
    expect(audioEngine.load).not.toHaveBeenCalled();
    expect(audioEngine.preload).toHaveBeenCalled();
  });
});
