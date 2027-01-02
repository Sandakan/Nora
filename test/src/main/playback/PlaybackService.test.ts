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
  removeDefaultAppProtocolFromFilePath: (p: string) => {
    const protocolPrefix = /^nora:[/\\]+localfiles[/\\]+/i;
    if (!protocolPrefix.test(p)) return p;
    const withoutQuery = p.split('?')[0];
    const stripped = withoutQuery.replace(protocolPrefix, '');
    try {
      return decodeURIComponent(stripped);
    } catch {
      return stripped;
    }
  }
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
    reaction: 'neutral',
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
    reaction: 'neutral',
    isKnownSource: false,
    isBlacklisted: false
  })),
  findSongOutsideLibraryByPath: vi.fn(() => undefined)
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
  clearDiscordRpcActivity: vi.fn(),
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

import audioEngine from '../../../../src/main/core/audioEngine';
import sendAudioData from '../../../../src/main/core/sendAudioData';
import { getUserSettings } from '../../../../src/main/db/queries/settings';
import { PlaybackService } from '../../../../src/main/playback/PlaybackService';
import { getSongRadioQueue } from '../../../../src/main/recommendations/recommendationEngine';

const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 15));

describe('PlaybackService', () => {
  let service: PlaybackService;
  let sentEvents: Array<{ channel: string; payload: unknown }>;
  let sentNotifications: Array<{ messageCode: string; data?: Record<string, unknown> }>;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(getUserSettings).mockResolvedValue({ enableSmartAutoPlay: false } as never);
    vi.mocked(getSongRadioQueue).mockResolvedValue([]);
    sentEvents = [];
    sentNotifications = [];
    service = new PlaybackService();
    service.configure({
      sendToRenderer: (channel, payload) => {
        sentEvents.push({ channel, payload });
      },
      sendNotification: (messageCode, data) => {
        sentNotifications.push({ messageCode, data });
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

  it('rewinds queue to track 1 paused without recording history and notifies when last song ends', async () => {
    await service.playSong(30, true);
    await flushMicrotasks();
    vi.clearAllMocks();

    await engineCallbacks.ended?.();
    await flushMicrotasks();

    expect(service.queue.position).toBe(0);
    expect(service.queue.currentSongId).toBe(10);
    expect(service.getStateSnapshot().isPlaying).toBe(false);
    expect(sendAudioData).toHaveBeenCalledWith(10, false);
    expect(audioEngine.load).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ autoPlay: false })
    );
    expect(sentNotifications).toContainEqual({
      messageCode: 'QUEUE_RESTARTED_FROM_TOP',
      data: undefined
    });
  });

  it('rewinds queue to track 1 paused and notifies on manual skipForward at last song', async () => {
    await service.playSong(30, true);
    await flushMicrotasks();
    vi.clearAllMocks();

    await service.skipForward('USER_SKIP');
    await flushMicrotasks();

    expect(service.queue.position).toBe(0);
    expect(service.queue.currentSongId).toBe(10);
    expect(service.getStateSnapshot().isPlaying).toBe(false);
    expect(sendAudioData).toHaveBeenCalledWith(10, false);
    expect(sentNotifications).toContainEqual({
      messageCode: 'QUEUE_RESTARTED_FROM_TOP',
      data: undefined
    });
  });

  it('handles 1-song queue with repeat-all and repeat-off on natural end and manual skip', async () => {
    service.queue.replaceQueue([42], 0);
    await service.playSong(42, true);
    await flushMicrotasks();

    // Repeat All enabled on 1-song queue -> seeks to 0 and keeps playing
    service.setRepeatMode('repeat');
    await flushMicrotasks();
    vi.clearAllMocks();

    await engineCallbacks.ended?.();
    await flushMicrotasks();
    expect(audioEngine.seek).toHaveBeenCalledWith(0);
    expect(audioEngine.resume).toHaveBeenCalled();
    expect(service.getStateSnapshot().isPlaying).toBe(true);

    // Repeat Off on 1-song queue -> pauses at 0:00 and notifies
    service.setRepeatMode('false');
    await flushMicrotasks();
    vi.clearAllMocks();

    await service.skipForward('USER_SKIP');
    await flushMicrotasks();
    expect(audioEngine.pause).toHaveBeenCalled();
    expect(audioEngine.seek).toHaveBeenCalledWith(0);
    expect(service.getStateSnapshot().isPlaying).toBe(false);
    expect(sentNotifications).toContainEqual({
      messageCode: 'QUEUE_RESTARTED_FROM_TOP',
      data: undefined
    });
  });

  it('eagerly preloads Smart Auto-Play without mutating queue until gapless transition', async () => {
    vi.mocked(getUserSettings).mockResolvedValue({ enableSmartAutoPlay: true } as never);
    vi.mocked(getSongRadioQueue).mockResolvedValue([101, 102, 103]);

    await service.playSong(30, true);
    await flushMicrotasks();

    expect(getSongRadioQueue).toHaveBeenCalledWith(30, 10);
    expect(service.queue.songIds).toEqual([10, 20, 30]);
    expect(service.getStateSnapshot().upNextSong?.songId).toBe(101);
    expect(audioEngine.preload).toHaveBeenCalledWith('C:/music/101.mp3', 180);

    await engineCallbacks.transitioned?.('C:/music/101.mp3');
    await flushMicrotasks();

    expect(service.queue.songIds).toEqual([10, 20, 30, 101, 102, 103]);
    expect(service.queue.currentSongId).toBe(101);
    expect(service.getStateSnapshot().isPlaying).toBe(true);
  });

  it('commits buffered Smart Auto-Play tracks on manual skipForward from last song', async () => {
    vi.mocked(getUserSettings).mockResolvedValue({ enableSmartAutoPlay: true } as never);
    vi.mocked(getSongRadioQueue).mockResolvedValue([201, 202]);

    await service.playSong(30, true);
    await flushMicrotasks();
    expect(service.queue.songIds).toEqual([10, 20, 30]);

    vi.clearAllMocks();
    await service.skipForward('USER_SKIP');
    await flushMicrotasks();

    expect(getSongRadioQueue).not.toHaveBeenCalled();
    expect(service.queue.songIds).toEqual([10, 20, 30, 201, 202]);
    expect(service.queue.currentSongId).toBe(201);
    expect(service.getStateSnapshot().isPlaying).toBe(true);
  });

  it('clears buffered Smart Auto-Play preload when refreshNextTrackPreload is called after disabling', async () => {
    vi.mocked(getUserSettings).mockResolvedValue({ enableSmartAutoPlay: true } as never);
    vi.mocked(getSongRadioQueue).mockResolvedValue([301, 302]);

    await service.playSong(30, true);
    await flushMicrotasks();
    expect(service.getStateSnapshot().upNextSong?.songId).toBe(301);

    vi.mocked(getUserSettings).mockResolvedValue({ enableSmartAutoPlay: false } as never);
    await service.refreshNextTrackPreload();
    await flushMicrotasks();

    expect(service.getStateSnapshot().upNextSong).toBeNull();

    // Even if engine fires transitioned from stale standby slot, it rewinds instead of playing 301
    await engineCallbacks.transitioned?.('C:/music/301.mp3');
    await flushMicrotasks();
    expect(service.queue.position).toBe(0);
    expect(service.queue.currentSongId).toBe(10);
    expect(service.getStateSnapshot().isPlaying).toBe(false);
  });

  it('waits for in-flight initialize() in whenReady() and broadcasts state/queue on completion', async () => {
    const freshService = new PlaybackService();
    const sentEvents: Array<{ channel: string; payload: unknown }> = [];
    freshService.configure({
      sendToRenderer: (channel, payload) => {
        sentEvents.push({ channel, payload });
      }
    });

    let resolveEqualizer!: (value: null) => void;
    const { getUserEqualizerPreset } =
      await import('../../../../src/main/db/queries/userPreferences');
    vi.mocked(getUserEqualizerPreset).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveEqualizer = resolve;
        })
    );

    const initPromise = freshService.initialize();
    let readyResolved = false;
    const readyPromise = (async () => {
      await freshService.whenReady();
      readyResolved = true;
    })();

    await flushMicrotasks();
    expect(readyResolved).toBe(false);

    resolveEqualizer(null);
    await Promise.all([initPromise, readyPromise]);

    expect(readyResolved).toBe(true);
    expect(sentEvents.map((e) => e.channel)).toContain('playback/stateChanged');
    expect(sentEvents.map((e) => e.channel)).toContain('playback/queueChanged');

    // Subsequent whenReady() resolves immediately
    await expect(freshService.whenReady()).resolves.toBeUndefined();
  });

  it('updates current song reaction and auto-skips on dislike only when next track is available', async () => {
    await service.playSong(10, true);
    await flushMicrotasks();

    service.updateCurrentSongReaction('liked');
    expect(service.getStateSnapshot().currentSong?.reaction).toBe('liked');

    service.updateCurrentSongReaction('disliked');
    expect(service.getStateSnapshot().currentSong?.reaction).toBe('disliked');

    // Queue is [10, 20, 30] at index 0 -> should skip to 20
    const skipped = await service.skipForwardIfNextAvailable();
    await flushMicrotasks();
    expect(skipped).toBe(true);
    expect(service.getStateSnapshot().currentSong?.songId).toBe(20);

    // Move to last song (index 2) with repeat=false and smartAutoPlay=false -> should NOT skip
    await service.playSong(30, true);
    await flushMicrotasks();
    const skippedAtEnd = await service.skipForwardIfNextAvailable();
    expect(skippedAtEnd).toBe(false);
    expect(service.getStateSnapshot().currentSong?.songId).toBe(30);
    expect(service.getStateSnapshot().isPlaying).toBe(true);
  });

  it('decodes percent-encoded nora:// URLs in playUnknownSource before loading', async () => {
    const sendAudioDataFromPathMod =
      await import('../../../../src/main/core/sendAudioDataFromPath');
    const audioEngineMod = await import('../../../../src/main/core/audioEngine');
    vi.mocked(sendAudioDataFromPathMod.findSongOutsideLibraryByPath).mockReturnValueOnce(undefined);
    vi.mocked(sendAudioDataFromPathMod.default).mockClear();
    vi.mocked(audioEngineMod.default.load).mockClear();

    const encodedUrl = 'nora://localfiles/C:/Downloads/100%25%20My%20Track.mp3';
    await service.playUnknownSource(encodedUrl, true);

    expect(sendAudioDataFromPathMod.default).toHaveBeenCalledWith('C:/Downloads/100% My Track.mp3');
    expect(audioEngineMod.default.load).toHaveBeenCalledWith(
      'C:/Downloads/100% My Track.mp3',
      expect.objectContaining({ autoPlay: true })
    );
  });

  it('reuses cached outside-library entry in playUnknownSource without re-parsing', async () => {
    const sendAudioDataFromPathMod =
      await import('../../../../src/main/core/sendAudioDataFromPath');
    const audioEngineMod = await import('../../../../src/main/core/audioEngine');
    const cachedSong = {
      songId: 4242,
      title: 'Cached External Song',
      duration: 150,
      path: 'nora://localfiles/C:/Downloads/100%25%20Cached.mp3',
      reaction: 'neutral',
      isKnownSource: false,
      isBlacklisted: false
    } as AudioPlayerData;

    vi.mocked(sendAudioDataFromPathMod.findSongOutsideLibraryByPath).mockReturnValueOnce(
      cachedSong
    );
    vi.mocked(sendAudioDataFromPathMod.default).mockClear();
    vi.mocked(audioEngineMod.default.load).mockClear();

    const result = await service.playUnknownSource(cachedSong.path, true);

    expect(result).toBe(cachedSong);
    expect(sendAudioDataFromPathMod.default).not.toHaveBeenCalled();
    expect(audioEngineMod.default.load).toHaveBeenCalledWith(
      'C:/Downloads/100% Cached.mp3',
      expect.objectContaining({ autoPlay: true })
    );
  });
});
