import type {
  PlaybackErrorEvent,
  PlaybackPositionTick,
  PlaybackStateSnapshot,
  QueueStateSnapshot
} from '../../../main/playback/types';
import { dispatch, store } from '../store/store';

type PlayerEventType =
  | 'timeUpdate'
  | 'durationChange'
  | 'play'
  | 'pause'
  | 'error'
  | 'seeking'
  | 'seeked'
  | 'songLoaded'
  | 'loadError'
  | 'queueChange'
  | 'queueMetadataChange';

type EventCallback<T = unknown> = (data: T) => void;

type QueueEventType = 'positionChange' | 'queueChange' | 'metadataChange';

/**
 * Thin renderer-side adapter for the Main-process QueueManager. Mirrors QueueStateSnapshot for
 * synchronous UI reads and forwards mutations over IPC.
 */
class QueueClient {
  songIds: number[] = [];
  position = 0;
  queueBeforeShuffle?: number[];
  metadata?: PlayerQueueMetadata;
  private listeners = new Map<QueueEventType, Set<EventCallback<unknown>>>();

  get currentSongId(): number | null {
    return this.songIds[this.position] ?? null;
  }

  get length(): number {
    return this.songIds.length;
  }

  get isEmpty(): boolean {
    return this.songIds.length === 0;
  }

  get hasNext(): boolean {
    return this.position < this.songIds.length - 1;
  }

  get hasPrevious(): boolean {
    return this.position > 0;
  }

  get nextSongId(): number | null {
    return this.songIds[this.position + 1] ?? null;
  }

  get previousSongId(): number | null {
    return this.songIds[this.position - 1] ?? null;
  }

  on<T = unknown>(event: QueueEventType, cb: EventCallback<T>): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(cb as EventCallback<unknown>);
    return () => this.off(event, cb);
  }

  off<T = unknown>(event: QueueEventType, cb: EventCallback<T>): void {
    this.listeners.get(event)?.delete(cb as EventCallback<unknown>);
  }

  applySnapshot(snapshot: QueueStateSnapshot): void {
    const prevPosition = this.position;
    const prevSongId = this.currentSongId;
    const prevMetadata = JSON.stringify(this.metadata ?? null);

    this.songIds = [...snapshot.songIds];
    this.position = snapshot.position;
    this.queueBeforeShuffle = snapshot.queueBeforeShuffle
      ? [...snapshot.queueBeforeShuffle]
      : undefined;
    this.metadata = snapshot.metadata ? { ...snapshot.metadata } : undefined;

    dispatch({ type: 'SYNC_QUEUE_STATE', data: snapshot });

    this.emit('queueChange', { queue: [...this.songIds], length: this.songIds.length });
    if (prevPosition !== this.position || prevSongId !== this.currentSongId) {
      this.emit('positionChange', {
        oldPosition: prevPosition,
        newPosition: this.position,
        currentSongId: this.currentSongId
      });
    }
    if (prevMetadata !== JSON.stringify(this.metadata ?? null)) {
      this.emit('metadataChange', this.metadata ?? {});
    }
  }

  private emit(event: QueueEventType, data: unknown): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const cb of set) {
      try {
        cb(data);
      } catch (err) {
        console.error(`[QueueClient] listener error for ${event}:`, err);
      }
    }
  }

  moveToPosition(position: number): boolean {
    void window.api.playback.jumpToQueueIndex(position, true);
    return true;
  }

  addSongIdsToNext(songIds: number[]): void {
    void window.api.playback.insertNext(songIds);
  }

  addSongIdsToEnd(songIds: number[]): void {
    void window.api.playback.addToQueue(songIds);
  }

  removeSongAtPosition(position: number): void {
    void window.api.playback.removeFromQueue(position);
  }

  removeSongId(songId: number): void {
    const idx = this.songIds.indexOf(songId);
    if (idx !== -1) {
      void window.api.playback.removeFromQueue(idx);
    }
  }

  reorder(fromIndex: number, toIndex: number): void {
    void window.api.playback.reorderQueue(fromIndex, toIndex);
  }

  clear(): void {
    void window.api.playback.clearQueue();
  }

  replaceQueue(
    songIds: number[],
    _newPosition = 0,
    _clearShuffleHistory = true,
    metadata?: PlayerQueueMetadata
  ): void {
    void window.api.playback.createQueue(
      songIds,
      metadata?.queueType ?? 'songs',
      store.state.player.isShuffling,
      metadata?.queueId,
      false
    );
  }

  shuffle(): void {
    void window.api.playback.toggleShuffle(true);
  }

  restoreFromShuffle(): void {
    void window.api.playback.toggleShuffle(false);
  }

  canRestoreFromShuffle(): boolean {
    return Array.isArray(this.queueBeforeShuffle) && this.queueBeforeShuffle.length > 0;
  }

  getAllSongIds(): number[] {
    return [...this.songIds];
  }

  getMetadata(): PlayerQueueMetadata {
    return this.metadata ?? {};
  }

  toJSON(): PlayerQueueJson {
    return {
      songIds: [...this.songIds],
      position: this.position,
      queueBeforeShuffle: this.queueBeforeShuffle ? [...this.queueBeforeShuffle] : undefined,
      metadata: this.metadata ? { ...this.metadata } : undefined
    };
  }
}

/**
 * Thin renderer-side adapter over Main's PlaybackService. Maintains EventTarget + `.on()`/`.off()`
 * compatibility for seekbars, lyrics, and UI hooks.
 */
class PlaybackClient extends EventTarget {
  readonly queue = new QueueClient();
  private listeners = new Map<PlayerEventType, Set<EventCallback<unknown>>>();
  private initialized = false;
  private unsubscribers: Array<() => void> = [];
  private errorListeners = new Set<(err: PlaybackErrorEvent) => void>();

  private state: PlaybackStateSnapshot = {
    isPlaying: false,
    isStalled: false,
    currentSong: null,
    upNextSong: null,
    isKnownSource: true,
    position: 0,
    duration: 0,
    volume: 50,
    isMuted: false,
    repeatMode: 'false',
    isShuffling: false,
    playbackRate: 1.0,
    selectedAudioDevice: ''
  };

  private lastTickPosition = 0;
  private lastTickTimestamp = performance.now();

  initialize(): void {
    if (this.initialized) return;
    this.initialized = true;

    if (!window.api?.playback) return;

    this.unsubscribers.push(
      window.api.playback.onStateChanged((snapshot) => this.applyStateSnapshot(snapshot)),
      window.api.playback.onQueueChanged((snapshot) => this.queue.applySnapshot(snapshot)),
      window.api.playback.onPositionTick((tick) => this.applyPositionTick(tick)),
      window.api.playback.onError((err) => {
        this.emit('error', new Error(err.message));
        for (const cb of this.errorListeners) {
          cb(err);
        }
      })
    );

    void Promise.all([window.api.playback.getState(), window.api.playback.getQueue()])
      .then(([stateSnap, queueSnap]) => {
        this.queue.applySnapshot(queueSnap);
        this.applyStateSnapshot(stateSnap);
      })
      .catch((err) => {
        console.error('[PlaybackClient] Failed to hydrate initial state from Main:', err);
      });
  }

  onErrorEvent(cb: (err: PlaybackErrorEvent) => void): () => void {
    this.errorListeners.add(cb);
    return () => this.errorListeners.delete(cb);
  }

  private applyStateSnapshot(snapshot: PlaybackStateSnapshot): void {
    const prevSongId = this.state.currentSong?.songId ?? null;
    const prevPlaying = this.state.isPlaying;
    const prevDuration = this.state.duration;

    this.state = snapshot;
    this.lastTickPosition = snapshot.position;
    this.lastTickTimestamp = performance.now();

    dispatch({ type: 'SYNC_PLAYBACK_STATE', data: snapshot });

    if (snapshot.currentSong && snapshot.currentSong.songId !== prevSongId) {
      this.emit('songLoaded', snapshot.currentSong);
      this.dispatchEvent(
        new CustomEvent('player/trackchange', { detail: snapshot.currentSong.songId })
      );
    }

    if (snapshot.duration !== prevDuration) {
      this.emit('durationChange', snapshot.duration);
    }

    if (snapshot.isPlaying !== prevPlaying) {
      this.emit(snapshot.isPlaying ? 'play' : 'pause');
    }
  }

  private applyPositionTick(tick: PlaybackPositionTick): void {
    this.state.position = tick.position;
    this.state.isPlaying = tick.isPlaying;
    this.lastTickPosition = tick.position;
    this.lastTickTimestamp = performance.now();

    this.emit('timeUpdate', tick.position);
    document.dispatchEvent(
      new CustomEvent('player/positionChange', {
        detail: Number(tick.position.toFixed(2))
      })
    );
  }

  on<T = unknown>(eventType: PlayerEventType, callback: EventCallback<T>): void {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, new Set());
    }
    this.listeners.get(eventType)!.add(callback as EventCallback<unknown>);
  }

  off<T = unknown>(eventType: PlayerEventType, callback: EventCallback<T>): void {
    this.listeners.get(eventType)?.delete(callback as EventCallback<unknown>);
  }

  private emit<T = unknown>(eventType: PlayerEventType, data?: T): void {
    const callbacks = this.listeners.get(eventType);
    if (callbacks) {
      for (const cb of callbacks) {
        cb(data);
      }
    }
    this.dispatchEvent(new CustomEvent(eventType, { detail: data }));
    if (eventType === 'timeUpdate') {
      this.dispatchEvent(new CustomEvent('timeupdate', { detail: data }));
    } else if (eventType === 'durationChange') {
      this.dispatchEvent(new CustomEvent('loadedmetadata', { detail: data }));
    } else if (eventType === 'songLoaded') {
      this.dispatchEvent(new CustomEvent('canplay', { detail: data }));
    }
  }

  // ========== COMPATIBILITY GETTERS / SETTERS ==========

  get currentSongId(): number | null {
    return this.state.currentSong?.songId ?? null;
  }

  get currentTime(): number {
    return this.getExactCurrentTime();
  }

  getExactCurrentTime(): number {
    if (!this.state.isPlaying) {
      return this.state.position;
    }
    const elapsed = (performance.now() - this.lastTickTimestamp) / 1000;
    const interpolated = this.lastTickPosition + elapsed * this.state.playbackRate;
    if (this.state.duration > 0 && interpolated > this.state.duration) {
      return this.state.duration;
    }
    return Math.max(0, interpolated);
  }

  set currentTime(time: number) {
    this.state.position = time;
    this.lastTickPosition = time;
    this.lastTickTimestamp = performance.now();
    this.emit('timeUpdate', time);
    document.dispatchEvent(
      new CustomEvent('player/positionChange', {
        detail: Number(time.toFixed(2))
      })
    );
    void window.api.playback.seek(time);
  }

  get duration(): number {
    return this.state.duration;
  }

  get paused(): boolean {
    return !this.state.isPlaying;
  }

  get volume(): number {
    return this.state.volume / 100;
  }

  set volume(value: number) {
    void window.api.playback.setVolume(Math.round(Math.max(0, Math.min(1, value)) * 100));
  }

  get muted(): boolean {
    return this.state.isMuted;
  }

  set muted(value: boolean) {
    void window.api.playback.toggleMute(value);
  }

  get playbackRate(): number {
    return this.state.playbackRate;
  }

  set playbackRate(value: number) {
    void window.api.playback.setPlaybackRate(value);
  }

  get src(): string {
    return this.state.currentSong?.path ?? '';
  }

  get error(): MediaError | null {
    return null;
  }

  // ========== CONTROL DELEGATES ==========

  play(): Promise<void> {
    return window.api.playback.play();
  }

  pause(): Promise<void> {
    return window.api.playback.pause();
  }

  togglePlayback(forcePlay?: boolean): Promise<void> {
    return window.api.playback.togglePlayPause(forcePlay);
  }

  seek(time: number): void {
    this.currentTime = time;
  }

  skipForward(reason: SongSkipReason = 'USER_SKIP'): Promise<void> {
    return window.api.playback.skipNext(reason);
  }

  skipBackward(): void {
    void window.api.playback.skipPrevious();
  }

  playSongById(songId: number, autoPlay = true): Promise<AudioPlayerData> {
    return window.api.playback.playSong(songId, autoPlay, true);
  }

  applyEqualizerSettings(eq: Equalizer, presetName?: string): void {
    const gains = [
      eq.thirtyTwoHertzFilter ?? 0,
      eq.sixtyFourHertzFilter ?? 0,
      eq.hundredTwentyFiveHertzFilter ?? 0,
      eq.twoHundredFiftyHertzFilter ?? 0,
      eq.fiveHundredHertzFilter ?? 0,
      eq.thousandHertzFilter ?? 0,
      eq.twoThousandHertzFilter ?? 0,
      eq.fourThousandHertzFilter ?? 0,
      eq.eightThousandHertzFilter ?? 0,
      eq.sixteenThousandHertzFilter ?? 0
    ];
    void window.api.playback.setEqualizer(gains, presetName, eq.preAmpValue ?? 0);
  }

  destroy(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];
    this.listeners.clear();
    this.errorListeners.clear();
    this.initialized = false;
  }
}

let clientInstance: PlaybackClient | null = null;

export function getPlaybackClient(): PlaybackClient {
  if (!clientInstance) {
    clientInstance = new PlaybackClient();
  }
  return clientInstance;
}

export type { PlaybackClient, QueueClient };
export default PlaybackClient;
