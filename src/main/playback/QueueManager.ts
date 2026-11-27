import logger from '../logger';
import type { QueueStateSnapshot } from './types';

export type QueueEventMap = {
  positionChange: {
    oldPosition: number;
    newPosition: number;
    currentSongId: number | null;
  };
  queueChange: {
    queue: number[];
    length: number;
  };
  metadataChange: {
    queueId?: string;
    queueType?: QueueTypes;
  };
  shuffled: {
    originalQueue: number[];
    shuffledQueue: number[];
    positions: number[];
  };
  restored: {
    restoredQueue: number[];
  };
  queueCleared: Record<string, never>;
};

type QueueEventKey = keyof QueueEventMap;
type Listener<T> = (data: T) => void;

/**
 * Framework-free in-memory playback queue manager for the Electron Main process.
 * Maintains song IDs, active index, shuffle restoration mapping, and source metadata.
 */
export class QueueManager {
  songIds: number[];
  position: number;
  queueBeforeShuffle?: number[];
  metadata?: PlayerQueueMetadata;
  private listeners = new Map<QueueEventKey, Set<Listener<unknown>>>();

  constructor(
    songIds: number[] = [],
    position = 0,
    queueBeforeShuffle?: number[],
    metadata?: PlayerQueueMetadata
  ) {
    this.songIds = [...songIds];
    this.position =
      this.songIds.length > 0 ? Math.max(0, Math.min(position, this.songIds.length - 1)) : 0;
    this.queueBeforeShuffle = queueBeforeShuffle ? [...queueBeforeShuffle] : undefined;
    this.metadata = metadata ? { ...metadata } : undefined;
  }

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

  on<K extends QueueEventKey>(event: K, callback: Listener<QueueEventMap[K]>): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(callback as Listener<unknown>);
    return () => this.off(event, callback);
  }

  off<K extends QueueEventKey>(event: K, callback: Listener<QueueEventMap[K]>): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.delete(callback as Listener<unknown>);
    if (set.size === 0) {
      this.listeners.delete(event);
    }
  }

  removeAllListeners(): void {
    this.listeners.clear();
  }

  private emit<K extends QueueEventKey>(event: K, data: QueueEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const cb of set) {
      try {
        (cb as Listener<QueueEventMap[K]>)(data);
      } catch (err) {
        logger.error(`Error in QueueManager listener for ${event}`, { error: String(err) });
      }
    }
  }

  moveToNext(): boolean {
    if (!this.hasNext) return false;
    const oldPosition = this.position;
    this.position += 1;
    this.emit('positionChange', {
      oldPosition,
      newPosition: this.position,
      currentSongId: this.currentSongId
    });
    return true;
  }

  moveToPrevious(): boolean {
    if (!this.hasPrevious) return false;
    const oldPosition = this.position;
    this.position -= 1;
    this.emit('positionChange', {
      oldPosition,
      newPosition: this.position,
      currentSongId: this.currentSongId
    });
    return true;
  }

  moveToStart(): boolean {
    if (this.position === 0 || this.songIds.length === 0) return false;
    const oldPosition = this.position;
    this.position = 0;
    this.emit('positionChange', {
      oldPosition,
      newPosition: 0,
      currentSongId: this.currentSongId
    });
    return true;
  }

  moveToPosition(position: number): boolean {
    if (position < 0 || position >= this.songIds.length) return false;
    const oldPosition = this.position;
    this.position = position;
    this.emit('positionChange', {
      oldPosition,
      newPosition: this.position,
      currentSongId: this.currentSongId
    });
    return true;
  }

  addSongIdsToNext(songIds: number[]): void {
    if (songIds.length === 0) return;
    this.queueBeforeShuffle = undefined;
    const insertAt = this.songIds.length === 0 ? 0 : this.position + 1;
    this.songIds.splice(insertAt, 0, ...songIds);
    this.emit('queueChange', { queue: [...this.songIds], length: this.songIds.length });
  }

  addSongIdsToEnd(songIds: number[]): void {
    if (songIds.length === 0) return;
    this.queueBeforeShuffle = undefined;
    this.songIds.push(...songIds);
    this.emit('queueChange', { queue: [...this.songIds], length: this.songIds.length });
  }

  removeSongAtPosition(position: number): number | null {
    if (position < 0 || position >= this.songIds.length) return null;
    this.queueBeforeShuffle = undefined;
    const [removed] = this.songIds.splice(position, 1);

    const oldPosition = this.position;
    const shouldEmitPos = position <= this.position;
    if (position < this.position) {
      this.position -= 1;
    } else if (position === this.position && this.position >= this.songIds.length) {
      this.position = Math.max(0, this.songIds.length - 1);
    }

    this.emit('queueChange', { queue: [...this.songIds], length: this.songIds.length });
    if (shouldEmitPos) {
      this.emit('positionChange', {
        oldPosition,
        newPosition: this.position,
        currentSongId: this.currentSongId
      });
    }
    return removed;
  }

  /**
   * Prunes deleted/blacklisted song IDs from the queue while keeping the active song index coherent.
   * Returns true if the currently playing song was removed.
   */
  removeSongIds(idsToRemove: number[]): boolean {
    if (idsToRemove.length === 0 || this.songIds.length === 0) return false;
    const removeSet = new Set(idsToRemove);
    const oldCurrentId = this.currentSongId;
    const oldPosition = this.position;

    let removedBeforeCurrent = 0;
    let currentWasRemoved = false;
    const nextQueue: number[] = [];

    for (let i = 0; i < this.songIds.length; i += 1) {
      const id = this.songIds[i];
      if (removeSet.has(id)) {
        if (i < this.position) removedBeforeCurrent += 1;
        if (i === this.position) currentWasRemoved = true;
      } else {
        nextQueue.push(id);
      }
    }

    if (nextQueue.length === this.songIds.length) return false;

    this.queueBeforeShuffle = undefined;
    this.songIds = nextQueue;
    this.position = Math.max(
      0,
      Math.min(this.position - removedBeforeCurrent, Math.max(0, this.songIds.length - 1))
    );

    this.emit('queueChange', { queue: [...this.songIds], length: this.songIds.length });

    if (currentWasRemoved || oldPosition !== this.position || oldCurrentId !== this.currentSongId) {
      this.emit('positionChange', {
        oldPosition,
        newPosition: this.position,
        currentSongId: this.currentSongId
      });
    }

    return currentWasRemoved;
  }

  reorder(fromIndex: number, toIndex: number): boolean {
    if (
      fromIndex < 0 ||
      fromIndex >= this.songIds.length ||
      toIndex < 0 ||
      toIndex >= this.songIds.length ||
      fromIndex === toIndex
    ) {
      return false;
    }

    this.queueBeforeShuffle = undefined;
    const [moved] = this.songIds.splice(fromIndex, 1);
    this.songIds.splice(toIndex, 0, moved);

    const oldPosition = this.position;
    if (this.position === fromIndex) {
      this.position = toIndex;
    } else if (fromIndex < this.position && toIndex >= this.position) {
      this.position -= 1;
    } else if (fromIndex > this.position && toIndex <= this.position) {
      this.position += 1;
    }

    this.emit('queueChange', { queue: [...this.songIds], length: this.songIds.length });
    if (oldPosition !== this.position) {
      this.emit('positionChange', {
        oldPosition,
        newPosition: this.position,
        currentSongId: this.currentSongId
      });
    }
    return true;
  }

  clear(): void {
    const oldPosition = this.position;
    this.songIds = [];
    this.position = 0;
    this.queueBeforeShuffle = undefined;
    this.emit('queueCleared', {});
    this.emit('queueChange', { queue: [], length: 0 });
    if (oldPosition !== 0) {
      this.emit('positionChange', {
        oldPosition,
        newPosition: 0,
        currentSongId: null
      });
    }
  }

  replaceQueue(
    songIds: number[],
    newPosition = 0,
    clearShuffleHistory = true,
    metadata?: PlayerQueueMetadata
  ): void {
    const oldPosition = this.position;
    const oldMetadata = this.metadata;
    this.songIds = [...songIds];
    this.position = newPosition >= 0 && newPosition < songIds.length ? newPosition : 0;
    if (clearShuffleHistory) {
      this.queueBeforeShuffle = undefined;
    }
    if (metadata !== undefined) {
      this.metadata = { ...metadata };
    }

    this.emit('queueChange', { queue: [...this.songIds], length: this.songIds.length });
    if (oldPosition !== this.position) {
      this.emit('positionChange', {
        oldPosition,
        newPosition: this.position,
        currentSongId: this.currentSongId
      });
    }
    if (metadata !== undefined && JSON.stringify(oldMetadata) !== JSON.stringify(metadata)) {
      this.emit('metadataChange', { queueId: metadata.queueId, queueType: metadata.queueType });
    }
  }

  shuffle(): { shuffledQueue: number[]; positions: number[] } {
    if (this.songIds.length <= 1) {
      return { shuffledQueue: [...this.songIds], positions: this.songIds.map((_, i) => i) };
    }

    const initialQueue = [...this.songIds];
    const currentSongId = this.songIds.splice(this.position, 1)[0];

    for (let i = this.songIds.length - 1; i > 0; i -= 1) {
      const randomIndex = Math.floor(Math.random() * (i + 1));
      [this.songIds[i], this.songIds[randomIndex]] = [this.songIds[randomIndex], this.songIds[i]];
    }

    if (currentSongId !== undefined) {
      this.songIds.unshift(currentSongId);
    }

    // Build index mapping supporting duplicate IDs accurately
    const usedTargetIndices = new Set<number>();
    const positions: number[] = [];
    for (const origId of initialQueue) {
      const idx = this.songIds.findIndex((id, k) => id === origId && !usedTargetIndices.has(k));
      usedTargetIndices.add(idx);
      positions.push(idx);
    }

    const oldPosition = this.position;
    this.position = 0;
    this.queueBeforeShuffle = positions;

    this.emit('shuffled', {
      originalQueue: initialQueue,
      shuffledQueue: [...this.songIds],
      positions
    });
    this.emit('queueChange', { queue: [...this.songIds], length: this.songIds.length });
    if (oldPosition !== 0) {
      this.emit('positionChange', {
        oldPosition,
        newPosition: 0,
        currentSongId: this.currentSongId
      });
    }

    return { shuffledQueue: [...this.songIds], positions };
  }

  restoreFromShuffle(currentSongId?: number): boolean {
    if (
      !Array.isArray(this.queueBeforeShuffle) ||
      this.queueBeforeShuffle.length === 0 ||
      this.queueBeforeShuffle.length !== this.songIds.length
    ) {
      return false;
    }

    const currentQueue = [...this.songIds];
    const restoredQueue = this.queueBeforeShuffle.map((idx) => currentQueue[idx]);
    const oldPosition = this.position;
    this.songIds = restoredQueue;

    if (currentSongId !== undefined) {
      const newPosition = this.songIds.indexOf(currentSongId);
      this.position = newPosition !== -1 ? newPosition : 0;
    } else {
      this.position = 0;
    }

    this.queueBeforeShuffle = undefined;
    this.emit('restored', { restoredQueue: [...this.songIds] });
    this.emit('queueChange', { queue: [...this.songIds], length: this.songIds.length });
    if (oldPosition !== this.position) {
      this.emit('positionChange', {
        oldPosition,
        newPosition: this.position,
        currentSongId: this.currentSongId
      });
    }
    return true;
  }

  setMetadata(queueId?: string, queueType?: QueueTypes): void {
    this.metadata = { queueId, queueType };
    this.emit('metadataChange', { queueId, queueType });
  }

  toSnapshot(): QueueStateSnapshot {
    return {
      songIds: [...this.songIds],
      position: this.position,
      queueBeforeShuffle: this.queueBeforeShuffle ? [...this.queueBeforeShuffle] : null,
      metadata: this.metadata ? { ...this.metadata } : null,
      length: this.songIds.length,
      currentSongId: this.currentSongId,
      nextSongId: this.nextSongId,
      previousSongId: this.previousSongId
    };
  }
}
