import { describe, expect, it, vi } from 'vitest';

import { QueueManager } from '../../../../src/main/playback/QueueManager';

vi.mock('../../../../src/main/logger', () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn()
  }
}));

describe('QueueManager', () => {
  it('initializes with clamped position and computes navigation properties', () => {
    const q = new QueueManager([10, 20, 30], 1, undefined, { queueType: 'songs' });
    expect(q.length).toBe(3);
    expect(q.currentSongId).toBe(20);
    expect(q.previousSongId).toBe(10);
    expect(q.nextSongId).toBe(30);
    expect(q.hasNext).toBe(true);
    expect(q.hasPrevious).toBe(true);

    const clamped = new QueueManager([10, 20], 99);
    expect(clamped.position).toBe(1);
    expect(clamped.currentSongId).toBe(20);
  });

  it('moves forward, backward, to start, and to arbitrary valid positions', () => {
    const q = new QueueManager([1, 2, 3]);
    const onPos = vi.fn();
    q.on('positionChange', onPos);

    expect(q.moveToNext()).toBe(true);
    expect(q.position).toBe(1);
    expect(q.moveToNext()).toBe(true);
    expect(q.position).toBe(2);
    expect(q.moveToNext()).toBe(false);

    expect(q.moveToPrevious()).toBe(true);
    expect(q.position).toBe(1);
    expect(q.moveToStart()).toBe(true);
    expect(q.position).toBe(0);
    expect(q.moveToPosition(2)).toBe(true);
    expect(q.position).toBe(2);
    expect(q.moveToPosition(-1)).toBe(false);
    expect(onPos).toHaveBeenCalledTimes(5);
  });

  it('shuffles while keeping current song at index 0 and restores original order even with duplicate IDs', () => {
    const q = new QueueManager([10, 20, 10, 30, 40], 2);
    const { shuffledQueue } = q.shuffle();

    expect(shuffledQueue).toHaveLength(5);
    expect(q.position).toBe(0);
    expect(q.currentSongId).toBe(10);

    expect(q.restoreFromShuffle(10)).toBe(true);
    expect(q.songIds).toEqual([10, 20, 10, 30, 40]);
    expect(q.currentSongId).toBe(10);
  });

  it('prunes deleted song IDs via removeSongIds and shifts position accurately', () => {
    const q = new QueueManager([100, 200, 300, 400], 2);
    const currentRemoved = q.removeSongIds([100, 400]);

    expect(currentRemoved).toBe(false);
    expect(q.songIds).toEqual([200, 300]);
    expect(q.position).toBe(1);
    expect(q.currentSongId).toBe(300);

    const currentRemoved2 = q.removeSongIds([300]);
    expect(currentRemoved2).toBe(true);
    expect(q.songIds).toEqual([200]);
    expect(q.position).toBe(0);
    expect(q.currentSongId).toBe(200);
  });

  it('reorders items and keeps active song index aligned', () => {
    const q = new QueueManager([1, 2, 3, 4], 1); // current is 2
    expect(q.reorder(1, 3)).toBe(true);
    expect(q.songIds).toEqual([1, 3, 4, 2]);
    expect(q.position).toBe(3);
    expect(q.currentSongId).toBe(2);

    expect(q.reorder(0, 2)).toBe(true);
    expect(q.songIds).toEqual([3, 4, 1, 2]);
    expect(q.position).toBe(3);
    expect(q.currentSongId).toBe(2);
  });
});
