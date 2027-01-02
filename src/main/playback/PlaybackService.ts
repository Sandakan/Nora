import { BrowserWindow } from 'electron';

import audioEngine, { type EngineTickPayload } from '../core/audioEngine';
import sendAudioData, { recordSongPlayback } from '../core/sendAudioData';
import sendAudioDataFromPath, { findSongOutsideLibraryByPath } from '../core/sendAudioDataFromPath';
import { getUserSettings } from '../db/queries/settings';
import { getAllSongs } from '../db/queries/songs';
import { getUserEqualizerPreset } from '../db/queries/userPreferences';
import { removeDefaultAppProtocolFromFilePath } from '../fs/resolveFilePaths';
import logger from '../logger';
import { getSongRadioQueue } from '../recommendations/recommendationEngine';
import { ListeningSessionManager } from './ListeningSessionManager';
import { PlaybackPersistence } from './PlaybackPersistence';
import { QueueManager } from './QueueManager';
import type {
  PlaybackErrorEvent,
  PlaybackPositionTick,
  PlaybackStateSnapshot,
  QueueStateSnapshot
} from './types';

const AUDIO_FADE_DURATION_MS = 250;
const MAX_CONSECUTIVE_LOAD_FAILURES = 3;

export interface PlaybackServiceDeps {
  sendToRenderer: (channel: string, ...args: unknown[]) => void;
  onPlaybackStateSideEffects?: (isPlaying: boolean) => void;
  sendNotification?: (messageCode: MessageCodes, data?: Record<string, unknown>) => void;
}

/**
 * Central Main-process playback orchestrator. Owns playback state, queue state, gapless preloading,
 * listening analytics, and DB persistence.
 */
export class PlaybackService {
  readonly queue = new QueueManager();
  private readonly listening = new ListeningSessionManager();
  private readonly persistence = new PlaybackPersistence();

  private initialized = false;
  private initializePromise: Promise<void> | null = null;
  private isRendererVisible = true;
  private isPlaying = false;
  private isStalled = false;
  private isPlaybackTransitioning = false;
  private isTransitioningTracks = false;
  private isHandlingGaplessTransition = false;
  private pendingAutoPlay = false;
  private pendingRecordHistory = true;

  private currentSong: AudioPlayerData | null = null;
  private preloadedSong: AudioPlayerData | null = null;
  private currentLoadedSongId: number | null = null;
  private currentLoadSequenceId = 0;
  private preloadSequenceId = 0;
  private pendingAutoPlaySongIds: number[] = [];
  private pendingAutoPlaySeedSongId: number | null = null;
  private consecutiveLoadFailures = 0;

  private position = 0;
  private duration = 0;
  private volume = 50;
  private isMuted = false;
  private repeatMode: RepeatTypes = 'false';
  private isShuffling = false;
  private playbackRate = 1.0;
  private selectedAudioDevice = '';

  private activeFadeTimeout: ReturnType<typeof setTimeout> | null = null;
  private lastPositionSaveMs = 0;
  private deps: PlaybackServiceDeps | null = null;

  configure(deps: PlaybackServiceDeps): void {
    this.deps = deps;
  }

  whenReady(): Promise<void> {
    return this.initializePromise ?? Promise.resolve();
  }

  async initialize(): Promise<void> {
    if (this.initializePromise) return this.initializePromise;
    if (this.initialized) return;

    this.initializePromise = this.performInitialize();
    return this.initializePromise;
  }

  private async performInitialize(): Promise<void> {
    this.initialized = true;

    const [{ preferences, session, queue }, eqPreset] = await Promise.all([
      this.persistence.hydrate(),
      getUserEqualizerPreset().catch(() => null)
    ]);

    this.volume = preferences.volume;
    this.isMuted = preferences.isMuted;
    this.repeatMode = preferences.repeatMode;
    this.isShuffling = preferences.isShuffling;
    this.playbackRate = preferences.playbackRate;
    this.selectedAudioDevice = preferences.selectedAudioDevice;

    if (queue.songIds.length > 0) {
      this.queue.replaceQueue(queue.songIds, queue.position, true, queue.metadata ?? undefined);
      if (queue.queueBeforeShuffle) {
        this.queue.queueBeforeShuffle = [...queue.queueBeforeShuffle];
      }
    } else {
      try {
        const all = await getAllSongs({ start: 0, end: 10000 });
        const ids = all.data.map((s) => s.id);
        if (ids.length > 0) {
          this.queue.replaceQueue(ids, 0, true, { queueType: 'songs' });
          if (this.isShuffling) {
            this.queue.shuffle();
          }
          this.saveQueueSnapshot();
        }
      } catch (err) {
        logger.warn('Failed to populate default queue on initialize', { error: String(err) });
      }
    }

    if (this.selectedAudioDevice) {
      try {
        audioEngine.setDevice(this.selectedAudioDevice);
      } catch (err) {
        logger.warn('Failed to restore saved audio device', { error: String(err) });
      }
    }

    if (
      eqPreset &&
      Array.isArray(eqPreset.frequencyBands) &&
      eqPreset.frequencyBands.length === 10
    ) {
      try {
        audioEngine.setEqGains(eqPreset.frequencyBands);
        audioEngine.setEqPreAmp(eqPreset.preAmpValue ?? 0);
      } catch (err) {
        logger.warn('Failed to apply saved equalizer preset', { error: String(err) });
      }
    }

    this.wireEngineListeners();
    this.wireQueueListeners();

    const targetSongId = session.currentSongId ?? this.queue.currentSongId;
    if (targetSongId !== null) {
      try {
        await this.loadSongById(targetSongId, {
          autoPlay: false,
          recordHistory: false,
          startPositionSecs: session.stoppedPosition > 0 ? session.stoppedPosition : 0
        });
      } catch (err) {
        logger.warn('Failed to restore last playback session song', {
          songId: targetSongId,
          error: String(err)
        });
      }
    }

    logger.info('PlaybackService initialized', {
      queueLength: this.queue.length,
      currentSongId: this.currentLoadedSongId
    });

    this.emitStateChanged();
    this.emitQueueChanged();
  }

  private wireEngineListeners(): void {
    audioEngine.onEnded(() => {
      void this.handleSongEnd();
    });

    audioEngine.onTransitioned((newPath) => {
      void this.handleTrackTransitioned(newPath);
    });

    audioEngine.onError((message) => {
      logger.error('[PlaybackService] Native audio engine error', { message });
      this.isPlaying = false;
      this.listening.onPause(this.position);
      this.deps?.onPlaybackStateSideEffects?.(false);
      this.emitStateChanged();
      this.emitError({
        code: 'ENGINE_DECODE_ERROR',
        message,
        songId: this.currentSong?.songId,
        fatal: true,
        consecutiveFailures: this.consecutiveLoadFailures
      });
    });

    audioEngine.onTick((tick: EngineTickPayload) => {
      this.position = tick.position;
      this.isPlaying = tick.isPlaying;

      const now = Date.now();
      if (tick.isPlaying && now - this.lastPositionSaveMs >= 2000) {
        this.lastPositionSaveMs = now;
        this.persistence.saveSession({ stoppedPosition: tick.position }, 2000);
      }

      if (this.isRendererVisible) {
        const payload: PlaybackPositionTick = {
          position: tick.position,
          timestampMs: tick.timestampMs,
          isPlaying: tick.isPlaying
        };
        this.emitToRenderer('playback/positionTick', payload);
      }
    });

    audioEngine.onDevicesChanged((payload) => {
      this.emitToRenderer('playback/devicesChanged', payload);
    });
  }

  private wireQueueListeners(): void {
    this.queue.on('positionChange', () => {
      this.saveQueueSnapshot();
      const songId = this.queue.currentSongId;
      const willAutoPlay = this.pendingAutoPlay;
      const shouldRecordHistory = this.pendingRecordHistory;
      this.pendingAutoPlay = false;
      this.pendingRecordHistory = true;

      if (songId !== null) {
        if (this.isHandlingGaplessTransition || songId === this.currentLoadedSongId) {
          this.emitQueueChanged();
          return;
        }
        void this.loadSongById(songId, {
          autoPlay: willAutoPlay,
          recordHistory: shouldRecordHistory
        }).catch((err) => {
          this.handleLoadFailure(songId, err, willAutoPlay);
        });
      } else {
        this.isTransitioningTracks = false;
        this.emitQueueChanged();
      }
    });

    this.queue.on('queueChange', () => {
      this.saveQueueSnapshot();
      this.emitQueueChanged();
      void this.preloadNextTrack();
    });

    this.queue.on('metadataChange', () => {
      this.saveQueueSnapshot();
      this.emitQueueChanged();
    });
  }

  setRendererVisible(visible: boolean): void {
    if (this.isRendererVisible === visible) return;
    this.isRendererVisible = visible;
    if (visible) {
      this.emitStateChanged();
      this.emitQueueChanged();
      this.emitToRenderer('playback/positionTick', {
        position: this.position,
        timestampMs: Date.now(),
        isPlaying: this.isPlaying
      } satisfies PlaybackPositionTick);
    }
  }

  getStateSnapshot(): PlaybackStateSnapshot {
    return {
      isPlaying: this.isPlaying,
      isStalled: this.isStalled,
      currentSong: this.currentSong,
      upNextSong: this.preloadedSong,
      isKnownSource: this.currentSong?.isKnownSource ?? true,
      position: this.position,
      duration: this.duration,
      volume: this.volume,
      isMuted: this.isMuted,
      repeatMode: this.repeatMode,
      isShuffling: this.isShuffling,
      playbackRate: this.playbackRate,
      selectedAudioDevice: this.selectedAudioDevice
    };
  }

  getQueueSnapshot(): QueueStateSnapshot {
    return this.queue.toSnapshot();
  }

  async playSong(songId: number, autoPlay = true, chosenByUser = true): Promise<AudioPlayerData> {
    if (!this.queue.songIds.includes(songId)) {
      this.queue.addSongIdsToEnd([songId]);
    }
    const idx = this.queue.songIds.indexOf(songId);
    if (idx !== -1 && idx !== this.queue.position) {
      this.pendingAutoPlay = autoPlay;
      this.queue.moveToPosition(idx);
      if (this.currentSong) return this.currentSong;
    }
    return this.loadSongById(songId, { autoPlay, chosenByUser });
  }

  async playUnknownSource(filePath: string, autoPlay = true): Promise<AudioPlayerData> {
    const cachedSong = findSongOutsideLibraryByPath(filePath);
    if (cachedSong) {
      if (cachedSong.isKnownSource) {
        return this.playSong(cachedSong.songId, autoPlay, true);
      }
      await this.loadSongData(cachedSong, { autoPlay, chosenByUser: true });
      return cachedSong;
    }

    const cleanPath = removeDefaultAppProtocolFromFilePath(filePath);
    const songData = await sendAudioDataFromPath(cleanPath);
    if (songData.isKnownSource) {
      return this.playSong(songData.songId, autoPlay, true);
    }
    await this.loadSongData(songData, { autoPlay, chosenByUser: true });
    return songData;
  }

  async play(): Promise<void> {
    if (!this.currentSong) return;
    if (this.isPlaying) return;

    this.isPlaying = true;
    this.isPlaybackTransitioning = true;
    this.listening.onPlay(this.position);
    audioEngine.setPlaybackStatus('playing', this.position);
    this.deps?.onPlaybackStateSideEffects?.(true);
    this.emitStateChanged();

    try {
      await this.fadeInNative();
    } finally {
      this.isPlaybackTransitioning = false;
    }
  }

  async pause(): Promise<void> {
    if (!this.isPlaying) return;

    this.position = audioEngine.getPosition();
    this.isPlaying = false;
    this.isPlaybackTransitioning = true;
    this.listening.onPause(this.position);
    audioEngine.setPlaybackStatus('paused', this.position);
    this.persistence.saveSession({ stoppedPosition: this.position }, 0);
    this.deps?.onPlaybackStateSideEffects?.(false);
    this.emitStateChanged();

    try {
      await this.fadeOutNative();
    } finally {
      this.isPlaybackTransitioning = false;
    }
  }

  async togglePlayback(forcePlay?: boolean): Promise<void> {
    if (!this.currentSong) {
      if (this.queue.currentSongId !== null) {
        await this.loadSongById(this.queue.currentSongId, { autoPlay: true });
      }
      return;
    }

    if (this.isPlaybackTransitioning && typeof forcePlay === 'boolean') {
      if (forcePlay === this.isPlaying) return;
    }

    const shouldPlay = typeof forcePlay === 'boolean' ? forcePlay : !this.isPlaying;
    if (shouldPlay) {
      await this.play();
    } else {
      await this.pause();
    }
  }

  stop(): void {
    this.listening.stopCurrentSession(false).catch((err) => {
      logger.debug('Failed to stop listening session.', { error: err });
    });
    audioEngine.stop();
    this.isPlaying = false;
    this.position = 0;
    audioEngine.setPlaybackStatus('stopped', 0);
    this.persistence.saveSession({ stoppedPosition: 0 }, 0);
    this.deps?.onPlaybackStateSideEffects?.(false);
    this.emitStateChanged();
  }

  seek(positionSecs: number): void {
    const clamped = Math.max(
      0,
      this.duration > 0 ? Math.min(positionSecs, this.duration) : positionSecs
    );
    this.position = clamped;
    audioEngine.seek(clamped);
    this.listening.onSeek(clamped);
    audioEngine.setPlaybackStatus(this.isPlaying ? 'playing' : 'paused', clamped);
    this.persistence.saveSession({ stoppedPosition: clamped }, 500);
    if (this.isRendererVisible) {
      this.emitToRenderer('playback/positionTick', {
        position: clamped,
        timestampMs: Date.now(),
        isPlaying: this.isPlaying
      } satisfies PlaybackPositionTick);
    }
  }

  async skipForward(reason: SongSkipReason = 'USER_SKIP'): Promise<void> {
    if (this.repeatMode === 'repeat-1' && reason !== 'USER_SKIP' && this.currentSong) {
      this.seek(0);
      await this.play();
      this.listening.startSession(this.currentSong, {
        isPlaying: true,
        playbackRate: this.playbackRate
      });
      return;
    }

    if (this.queue.hasNext) {
      this.pendingAutoPlay = true;
      this.queue.moveToNext();
      return;
    }

    if (this.repeatMode === 'repeat' && this.queue.length > 0) {
      await this.restartFromQueueStartAndPlay();
      return;
    }

    if (
      this.currentSong?.songId &&
      (await this.commitPendingOrFetchAutoPlay(this.currentSong.songId))
    ) {
      this.pendingAutoPlay = true;
      this.queue.moveToNext();
      return;
    }

    await this.rewindQueueToStartPaused();
  }

  async skipForwardIfNextAvailable(): Promise<boolean> {
    if (this.queue.hasNext || (this.repeatMode === 'repeat' && this.queue.length > 0)) {
      await this.skipForward('USER_SKIP');
      return true;
    }

    if (this.currentSong?.songId) {
      const settings = await getUserSettings().catch(() => null);
      if (settings?.enableSmartAutoPlay) {
        await this.skipForward('USER_SKIP');
        return true;
      }
    }

    return false;
  }

  skipBackward(): void {
    if (this.position > 5) {
      this.seek(0);
      return;
    }

    if (this.queue.hasPrevious) {
      this.pendingAutoPlay = true;
      this.queue.moveToPrevious();
    } else if (this.queue.length > 0) {
      this.pendingAutoPlay = true;
      this.queue.moveToStart();
    }
  }

  setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(100, Math.round(volume)));
    this.volume = clamped;
    const effective = this.isMuted ? 0 : clamped / 100;
    audioEngine.setVolume(effective);
    this.persistence.savePreferences({ volume: clamped });
    this.emitStateChanged();
  }

  toggleMute(forceMuted?: boolean): void {
    const nextMuted = typeof forceMuted === 'boolean' ? forceMuted : !this.isMuted;
    if (this.isMuted === nextMuted) return;
    this.isMuted = nextMuted;
    const effective = nextMuted ? 0 : this.volume / 100;
    audioEngine.setVolume(effective);
    this.persistence.savePreferences({ isMuted: nextMuted });
    this.emitStateChanged();
  }

  setRepeatMode(mode?: RepeatTypes): void {
    const nextMode: RepeatTypes =
      mode ??
      (this.repeatMode === 'false'
        ? 'repeat'
        : this.repeatMode === 'repeat'
          ? 'repeat-1'
          : 'false');
    if (this.repeatMode === nextMode) return;
    this.repeatMode = nextMode;
    this.persistence.savePreferences({ repeatMode: nextMode });
    this.emitStateChanged();
    void this.preloadNextTrack();
  }

  toggleShuffle(forceShuffling?: boolean): void {
    const nextShuffling = typeof forceShuffling === 'boolean' ? forceShuffling : !this.isShuffling;
    this.isShuffling = nextShuffling;
    if (nextShuffling) {
      if (!this.queue.isEmpty) {
        this.queue.shuffle();
      }
    } else if (this.currentSong?.songId) {
      this.queue.restoreFromShuffle(this.currentSong.songId);
    } else {
      this.queue.restoreFromShuffle();
    }
    this.persistence.savePreferences({ isShuffling: nextShuffling });
    this.emitStateChanged();
  }

  setPlaybackRate(rate: number): void {
    const clamped = Math.max(0.25, Math.min(4.0, rate));
    if (this.playbackRate === clamped) return;
    this.playbackRate = clamped;
    audioEngine.setPlaybackRate(clamped);
    this.listening.onRateChange(clamped);
    this.persistence.savePreferences({ playbackRate: clamped });
    this.emitStateChanged();
  }

  setAudioDevice(deviceName: string): void {
    this.selectedAudioDevice = deviceName;
    audioEngine.setDevice(deviceName);
    this.persistence.savePreferences({ selectedAudioDevice: deviceName });
    this.emitStateChanged();
  }

  listAudioDevices(): string[] {
    return audioEngine.listDevices();
  }

  getDefaultAudioDevice(): string {
    return audioEngine.getDefaultDevice();
  }

  setEqualizer(gains: number[], presetName?: string, preAmpValue?: number): void {
    audioEngine.setEqGains(gains);
    const hasPreAmp = typeof preAmpValue === 'number' && Number.isFinite(preAmpValue);
    if (hasPreAmp) {
      audioEngine.setEqPreAmp(preAmpValue);
    }
    this.persistence.saveEqualizer({
      frequencyBands: gains,
      ...(hasPreAmp ? { preAmpValue } : {}),
      isEnabled: gains.some((g) => g !== 0) || (hasPreAmp && preAmpValue !== 0),
      ...(presetName ? { presetName } : {})
    });
  }

  createQueue(
    songIds: number[],
    queueType: QueueTypes,
    isShuffle = this.isShuffling,
    queueId?: string | number,
    startPlaying = false
  ): void {
    this.queue.replaceQueue(songIds, 0, true, {
      queueId: queueId === undefined ? undefined : String(queueId),
      queueType
    });

    if (this.isShuffling !== isShuffle) {
      this.isShuffling = isShuffle;
      this.persistence.savePreferences({ isShuffling: isShuffle });
    }

    if (isShuffle && !this.queue.isEmpty) {
      this.queue.shuffle();
    }

    this.emitStateChanged();

    if (startPlaying && this.queue.currentSongId !== null) {
      void this.loadSongById(this.queue.currentSongId, { autoPlay: true, chosenByUser: true });
    }
  }

  addToQueue(songIds: number[]): void {
    this.queue.addSongIdsToEnd(songIds);
  }

  insertNext(songIds: number[]): void {
    this.queue.addSongIdsToNext(songIds);
  }

  removeFromQueue(position: number): void {
    this.queue.removeSongAtPosition(position);
  }

  reorderQueue(fromIndex: number, toIndex: number): void {
    this.queue.reorder(fromIndex, toIndex);
  }

  clearQueue(): void {
    this.queue.clear();
    this.stop();
    this.currentSong = null;
    this.currentLoadedSongId = null;
    this.persistence.saveSession({ currentSongId: null, stoppedPosition: 0 }, 0);
    this.emitStateChanged();
  }

  jumpToQueueIndex(position: number, autoPlay = true): void {
    this.pendingAutoPlay = autoPlay;
    this.queue.moveToPosition(position);
  }

  onSongsRemoved(songIds: number[]): void {
    const currentRemoved = this.queue.removeSongIds(songIds);
    if (currentRemoved && this.queue.isEmpty) {
      this.stop();
      this.currentSong = null;
      this.currentLoadedSongId = null;
      this.persistence.saveSession({ currentSongId: null, stoppedPosition: 0 }, 0);
      this.emitStateChanged();
    }
  }

  updateCurrentSongReaction(reaction: SongReaction): void {
    if (!this.currentSong) return;
    this.currentSong = { ...this.currentSong, reaction };
    this.emitStateChanged();
  }

  async flushPersistence(): Promise<void> {
    if (this.isPlaying) {
      this.position = audioEngine.getPosition();
    }
    await this.listening.stopCurrentSession(false);
    if (this.currentSong?.isKnownSource) {
      this.persistence.saveSession(
        { currentSongId: this.currentSong.songId, stoppedPosition: this.position },
        0
      );
    }
    await this.persistence.flush();
  }

  destroy(): void {
    if (this.activeFadeTimeout) {
      clearTimeout(this.activeFadeTimeout);
      this.activeFadeTimeout = null;
    }
    this.persistence.dispose();
    this.listening.stopCurrentSession(false).catch((err) => {
      logger.debug('Failed to stop listening session on destroy.', { error: err });
    });
    this.queue.removeAllListeners();
  }

  // ========== INTERNAL ORCHESTRATION ==========

  private async loadSongById(
    songId: number,
    options: {
      autoPlay?: boolean;
      recordHistory?: boolean;
      chosenByUser?: boolean;
      startPositionSecs?: number;
    } = {}
  ): Promise<AudioPlayerData> {
    const songData = await sendAudioData(songId, options.recordHistory ?? true);
    await this.loadSongData(songData, options);
    return songData;
  }

  private async loadSongData(
    songData: AudioPlayerData,
    options: { autoPlay?: boolean; chosenByUser?: boolean; startPositionSecs?: number } = {}
  ): Promise<void> {
    const sequenceId = ++this.currentLoadSequenceId;
    if (this.activeFadeTimeout) {
      clearTimeout(this.activeFadeTimeout);
      this.activeFadeTimeout = null;
    }

    const rawPath = removeDefaultAppProtocolFromFilePath(songData.path);
    const effectiveVolume = this.isMuted ? 0 : this.volume / 100;
    const autoPlay = options.autoPlay ?? true;

    const meta = await audioEngine.load(rawPath, {
      autoPlay,
      volume: effectiveVolume,
      playbackRate: this.playbackRate,
      fallbackDuration: songData.duration,
      metadata: {
        title: songData.title,
        artist: songData.artists?.map((a) => a.name).join(', ') || 'Unknown Artist',
        album: songData.album?.name || 'Unknown Album',
        durationSecs: songData.duration,
        coverUrl: songData.artworkPath
      }
    });

    if (sequenceId !== this.currentLoadSequenceId) return;

    this.currentSong = songData;
    this.currentLoadedSongId = songData.songId;
    this.consecutiveLoadFailures = 0;
    this.isTransitioningTracks = false;
    this.duration = meta?.durationSecs > 0 ? meta.durationSecs : songData.duration;
    this.position = options.startPositionSecs ?? 0;

    if (options.startPositionSecs && options.startPositionSecs > 0) {
      audioEngine.seek(options.startPositionSecs);
    }

    this.isPlaying = autoPlay;
    audioEngine.setPlaybackStatus(autoPlay ? 'playing' : 'paused', this.position);
    this.deps?.onPlaybackStateSideEffects?.(autoPlay);

    if (songData.isKnownSource) {
      this.persistence.saveSession(
        { currentSongId: songData.songId, stoppedPosition: this.position },
        0
      );
    }

    this.listening.startSession(songData, {
      isPlaying: autoPlay,
      playbackRate: this.playbackRate,
      chosenByUser: options.chosenByUser ?? false
    });

    this.emitStateChanged();
    this.emitQueueChanged();
    void this.preloadNextTrack();
  }

  async refreshNextTrackPreload(): Promise<void> {
    this.pendingAutoPlaySongIds = [];
    this.pendingAutoPlaySeedSongId = null;
    await this.preloadNextTrack();
  }

  private async preloadNextTrack(): Promise<void> {
    const sequenceId = ++this.preloadSequenceId;
    const prevPreloadedId = this.preloadedSong?.songId ?? null;
    try {
      if (this.repeatMode === 'repeat-1' && this.currentSong) {
        this.pendingAutoPlaySongIds = [];
        this.pendingAutoPlaySeedSongId = null;
        const rawPath = removeDefaultAppProtocolFromFilePath(this.currentSong.path);
        this.preloadedSong = this.currentSong;
        audioEngine.preload(rawPath, this.currentSong.duration);
      } else {
        let nextId: number | null = null;
        if (this.queue.hasNext) {
          this.pendingAutoPlaySongIds = [];
          this.pendingAutoPlaySeedSongId = null;
          nextId = this.queue.nextSongId;
        } else if (this.repeatMode === 'repeat' && this.queue.length > 0) {
          this.pendingAutoPlaySongIds = [];
          this.pendingAutoPlaySeedSongId = null;
          nextId = this.queue.songIds[0];
        } else if (this.currentSong?.songId) {
          const settings = await getUserSettings();
          if (sequenceId !== this.preloadSequenceId) return;

          if (settings.enableSmartAutoPlay) {
            let radioIds =
              this.pendingAutoPlaySeedSongId === this.currentSong.songId
                ? this.pendingAutoPlaySongIds
                : [];
            if (radioIds.length === 0) {
              radioIds = await getSongRadioQueue(this.currentSong.songId, 10);
              if (sequenceId !== this.preloadSequenceId) return;
            }
            this.pendingAutoPlaySongIds = radioIds;
            this.pendingAutoPlaySeedSongId = this.currentSong.songId;
            nextId = radioIds[0] ?? null;
          } else {
            this.pendingAutoPlaySongIds = [];
            this.pendingAutoPlaySeedSongId = null;
          }
        } else {
          this.pendingAutoPlaySongIds = [];
          this.pendingAutoPlaySeedSongId = null;
        }

        if (nextId !== null) {
          const nextSong = await sendAudioData(nextId, false);
          if (sequenceId !== this.preloadSequenceId) return;
          this.preloadedSong = nextSong;
          const rawPath = removeDefaultAppProtocolFromFilePath(nextSong.path);
          audioEngine.preload(rawPath, nextSong.duration);
        } else {
          this.preloadedSong = null;
        }
      }

      if ((this.preloadedSong?.songId ?? null) !== prevPreloadedId) {
        this.emitStateChanged();
      }
    } catch (err) {
      logger.debug('Failed to preload next track', { error: String(err) });
    }
  }

  private async handleTrackTransitioned(newPath: string): Promise<void> {
    if (this.repeatMode === 'repeat-1' && this.currentSong) {
      await this.listening.stopCurrentSession(true);
      this.position = 0;
      this.listening.startSession(this.currentSong, {
        isPlaying: true,
        playbackRate: this.playbackRate
      });
      this.emitStateChanged();
      void this.preloadNextTrack();
      return;
    }

    const isUsingPendingAutoPlay = !this.queue.hasNext && this.repeatMode !== 'repeat';
    if (isUsingPendingAutoPlay) {
      const settings = await getUserSettings().catch(() => null);
      if (
        !settings?.enableSmartAutoPlay ||
        this.pendingAutoPlaySongIds.length === 0 ||
        this.pendingAutoPlaySeedSongId !== this.currentSong?.songId
      ) {
        await this.rewindQueueToStartPaused();
        return;
      }
    }

    let nextSong = this.preloadedSong;
    if (
      !nextSong ||
      (newPath && !removeDefaultAppProtocolFromFilePath(nextSong.path).includes(newPath))
    ) {
      const nextId =
        this.queue.nextSongId ??
        (this.repeatMode === 'repeat'
          ? this.queue.songIds[0]
          : (this.pendingAutoPlaySongIds[0] ?? null));
      if (nextId !== null) {
        nextSong = await sendAudioData(nextId, false).catch(() => null);
      }
    }

    if (!nextSong) return;

    await this.listening.stopCurrentSession(true);
    void recordSongPlayback(nextSong.songId, nextSong);

    this.preloadedSong = null;
    this.currentSong = nextSong;
    this.currentLoadedSongId = nextSong.songId;
    this.duration = nextSong.duration;
    this.position = 0;
    this.isPlaying = true;
    this.isHandlingGaplessTransition = true;

    try {
      if (this.queue.hasNext) {
        this.queue.moveToNext();
      } else if (this.repeatMode === 'repeat') {
        this.queue.moveToStart();
      } else if (this.pendingAutoPlaySongIds.length > 0) {
        const radioIds = this.pendingAutoPlaySongIds;
        this.pendingAutoPlaySongIds = [];
        this.pendingAutoPlaySeedSongId = null;
        this.queue.addSongIdsToEnd(radioIds);
        if (this.queue.hasNext) {
          this.queue.moveToNext();
        }
      }
    } finally {
      this.isHandlingGaplessTransition = false;
    }

    this.persistence.saveSession({ currentSongId: nextSong.songId, stoppedPosition: 0 }, 0);
    this.listening.startSession(nextSong, {
      isPlaying: true,
      playbackRate: this.playbackRate
    });

    this.emitStateChanged();
    this.emitQueueChanged();
    void this.preloadNextTrack();
  }

  private async handleSongEnd(): Promise<void> {
    if (this.isTransitioningTracks) return;
    this.isTransitioningTracks = true;
    await this.listening.stopCurrentSession(true);

    this.isPlaying = false;
    this.position = 0;

    if (this.repeatMode === 'repeat-1' && this.currentSong) {
      this.isTransitioningTracks = false;
      this.seek(0);
      await this.play();
      this.listening.startSession(this.currentSong, {
        isPlaying: true,
        playbackRate: this.playbackRate
      });
      return;
    }

    if (this.queue.hasNext) {
      this.pendingAutoPlay = true;
      this.queue.moveToNext();
      return;
    }

    if (this.repeatMode === 'repeat' && this.queue.length > 0) {
      await this.restartFromQueueStartAndPlay();
      return;
    }

    if (
      this.currentSong?.songId &&
      (await this.commitPendingOrFetchAutoPlay(this.currentSong.songId))
    ) {
      this.pendingAutoPlay = true;
      this.queue.moveToNext();
      return;
    }

    await this.rewindQueueToStartPaused();
  }

  private async restartFromQueueStartAndPlay(): Promise<void> {
    if (this.queue.length === 0) return;

    if (
      (this.queue.position === 0 || this.queue.songIds[0] === this.currentLoadedSongId) &&
      this.currentSong
    ) {
      if (this.queue.position > 0) {
        this.isHandlingGaplessTransition = true;
        try {
          this.queue.moveToStart();
        } finally {
          this.isHandlingGaplessTransition = false;
        }
      }
      this.isTransitioningTracks = false;
      this.seek(0);
      await this.play();
      this.listening.startSession(this.currentSong, {
        isPlaying: true,
        playbackRate: this.playbackRate
      });
      void this.preloadNextTrack();
      return;
    }

    this.pendingAutoPlay = true;
    this.pendingRecordHistory = true;
    this.queue.moveToStart();
  }

  private async commitPendingOrFetchAutoPlay(seedSongId: number): Promise<boolean> {
    try {
      const settings = await getUserSettings();
      if (!settings.enableSmartAutoPlay) {
        this.pendingAutoPlaySongIds = [];
        this.pendingAutoPlaySeedSongId = null;
        return false;
      }

      let radioIds =
        this.pendingAutoPlaySeedSongId === seedSongId ? this.pendingAutoPlaySongIds : [];
      if (radioIds.length === 0) {
        radioIds = await getSongRadioQueue(seedSongId, 10);
      }

      this.pendingAutoPlaySongIds = [];
      this.pendingAutoPlaySeedSongId = null;

      if (radioIds.length > 0) {
        this.queue.addSongIdsToEnd(radioIds);
        return this.queue.hasNext;
      }
    } catch (err) {
      logger.error('Smart Auto-Play error', { error: String(err) });
    }
    return false;
  }

  private async rewindQueueToStartPaused(): Promise<void> {
    await this.listening.stopCurrentSession(true);
    this.pendingAutoPlaySongIds = [];
    this.pendingAutoPlaySeedSongId = null;
    this.isTransitioningTracks = false;

    if (this.queue.length > 0 && this.queue.position > 0) {
      const firstSongId = this.queue.songIds[0];
      if (firstSongId !== this.currentLoadedSongId) {
        this.pendingAutoPlay = false;
        this.pendingRecordHistory = false;
        this.queue.moveToStart();
        this.deps?.sendNotification?.('QUEUE_RESTARTED_FROM_TOP');
        return;
      }
      this.isHandlingGaplessTransition = true;
      try {
        this.queue.moveToStart();
      } finally {
        this.isHandlingGaplessTransition = false;
      }
    }

    audioEngine.pause();
    audioEngine.seek(0);
    this.isPlaying = false;
    this.position = 0;
    audioEngine.setPlaybackStatus('paused', 0);
    if (this.currentSong?.isKnownSource) {
      this.persistence.saveSession(
        { currentSongId: this.currentSong.songId, stoppedPosition: 0 },
        0
      );
    } else {
      this.persistence.saveSession({ stoppedPosition: 0 }, 0);
    }
    this.deps?.onPlaybackStateSideEffects?.(false);
    this.emitStateChanged();
    void this.preloadNextTrack();

    if (this.queue.length > 0) {
      this.deps?.sendNotification?.('QUEUE_RESTARTED_FROM_TOP');
    }
  }

  private handleLoadFailure(songId: number, error: unknown, willAutoPlay: boolean): void {
    this.isTransitioningTracks = false;
    this.consecutiveLoadFailures += 1;
    const message = error instanceof Error ? error.message : String(error);
    logger.error('Failed to load song in PlaybackService', {
      songId,
      consecutiveFailures: this.consecutiveLoadFailures,
      error: message
    });

    if (this.consecutiveLoadFailures < MAX_CONSECUTIVE_LOAD_FAILURES && this.queue.hasNext) {
      this.emitError({
        code: 'SONG_LOAD_FAILED',
        message,
        songId,
        fatal: false,
        consecutiveFailures: this.consecutiveLoadFailures
      });
      this.pendingAutoPlay = willAutoPlay;
      setTimeout(() => this.queue.moveToNext(), 0);
      return;
    }

    this.consecutiveLoadFailures = 0;
    this.isPlaying = false;
    this.deps?.onPlaybackStateSideEffects?.(false);
    this.emitStateChanged();
    this.emitError({
      code: 'CIRCUIT_BREAKER_TRIPPED',
      message,
      songId,
      fatal: true,
      consecutiveFailures: MAX_CONSECUTIVE_LOAD_FAILURES
    });
  }

  private fadeOutNative(): Promise<void> {
    if (this.activeFadeTimeout) {
      clearTimeout(this.activeFadeTimeout);
      this.activeFadeTimeout = null;
    }
    return new Promise((resolve) => {
      audioEngine.setVolumeWithRamp(0, AUDIO_FADE_DURATION_MS);
      this.activeFadeTimeout = setTimeout(() => {
        this.activeFadeTimeout = null;
        audioEngine.pause();
        resolve();
      }, AUDIO_FADE_DURATION_MS);
    });
  }

  private fadeInNative(): Promise<void> {
    if (this.activeFadeTimeout) {
      clearTimeout(this.activeFadeTimeout);
      this.activeFadeTimeout = null;
    }
    return new Promise((resolve) => {
      const target = this.isMuted ? 0 : this.volume / 100;
      audioEngine.setVolume(0);
      audioEngine.resume();
      audioEngine.setVolumeWithRamp(target, AUDIO_FADE_DURATION_MS);
      this.activeFadeTimeout = setTimeout(() => {
        this.activeFadeTimeout = null;
        resolve();
      }, AUDIO_FADE_DURATION_MS);
    });
  }

  private saveQueueSnapshot(): void {
    this.persistence.saveQueue({
      position: this.queue.position,
      songIds: [...this.queue.songIds],
      queueBeforeShuffle: this.queue.queueBeforeShuffle ? [...this.queue.queueBeforeShuffle] : null,
      metadata: this.queue.metadata ?? null
    });
  }

  private emitStateChanged(): void {
    this.emitToRenderer('playback/stateChanged', this.getStateSnapshot());
  }

  private emitQueueChanged(): void {
    this.emitToRenderer('playback/queueChanged', this.getQueueSnapshot());
  }

  private emitError(event: PlaybackErrorEvent): void {
    this.emitToRenderer('playback/error', event);
  }

  private emitToRenderer(channel: string, payload: unknown): void {
    if (this.deps?.sendToRenderer) {
      this.deps.sendToRenderer(channel, payload);
      return;
    }
    const win = BrowserWindow.getAllWindows()[0];
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }
}
