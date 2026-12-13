import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@main/db/db', () => ({
  db: {
    transaction: vi.fn(async (cb: (trx: unknown) => Promise<void>) => cb({}))
  }
}));

vi.mock('@main/db/queries/songs', () => ({
  getSongReactions: vi.fn(),
  updateSongReactions: vi.fn().mockResolvedValue([])
}));

vi.mock('../../../../src/main/logger', () => ({
  default: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

vi.mock('../../../../src/main/main', () => ({
  dataUpdateEvent: vi.fn()
}));

vi.mock('../../../../src/main/other/listenBrainz/sendFeedback', () => ({
  sendReactionDataToListenBrainz: vi.fn().mockResolvedValue(undefined)
}));

import { getSongReactions, updateSongReactions } from '@main/db/queries/songs';

import setSongReaction from '../../../../src/main/core/setSongReaction';
import { dataUpdateEvent } from '../../../../src/main/main';
import { sendReactionDataToListenBrainz } from '../../../../src/main/other/listenBrainz/sendFeedback';

describe('setSongReaction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('transitions neutral/liked songs to disliked while clearing prior likes', async () => {
    vi.mocked(getSongReactions).mockResolvedValueOnce([
      { id: 1, reaction: 'liked' },
      { id: 2, reaction: 'neutral' },
      { id: 3, reaction: 'disliked' }
    ]);

    const res = await setSongReaction([1, 2, 3], 'disliked');

    expect(res).toEqual({
      liked: [],
      disliked: [1, 2],
      neutral: [],
      clearedLikes: [1],
      clearedDislikes: []
    });
    expect(updateSongReactions).toHaveBeenCalledWith([1, 2], 'disliked', expect.anything());
    expect(dataUpdateEvent).toHaveBeenCalledWith('songs/likes', [1]);
    expect(dataUpdateEvent).toHaveBeenCalledWith('songs/dislikes', [1, 2]);
    expect(sendReactionDataToListenBrainz).toHaveBeenCalledWith(res);
  });

  it('transitions disliked songs to liked while clearing prior dislikes', async () => {
    vi.mocked(getSongReactions).mockResolvedValueOnce([
      { id: 10, reaction: 'disliked' },
      { id: 11, reaction: 'neutral' }
    ]);

    const res = await setSongReaction([10, 11], 'liked');

    expect(res).toEqual({
      liked: [10, 11],
      disliked: [],
      neutral: [],
      clearedLikes: [],
      clearedDislikes: [10]
    });
    expect(updateSongReactions).toHaveBeenCalledWith([10, 11], 'liked', expect.anything());
    expect(dataUpdateEvent).toHaveBeenCalledWith('songs/likes', [10, 11]);
    expect(dataUpdateEvent).toHaveBeenCalledWith('songs/dislikes', [10]);
  });

  it('toggles between liked and neutral when targetReaction is omitted', async () => {
    vi.mocked(getSongReactions).mockResolvedValueOnce([
      { id: 5, reaction: 'liked' },
      { id: 6, reaction: 'disliked' },
      { id: 7, reaction: 'neutral' }
    ]);

    const res = await setSongReaction([5, 6, 7]);

    expect(res).toEqual({
      liked: [6, 7],
      disliked: [],
      neutral: [5],
      clearedLikes: [5],
      clearedDislikes: [6]
    });
    expect(updateSongReactions).toHaveBeenCalledWith([5], 'neutral', expect.anything());
    expect(updateSongReactions).toHaveBeenCalledWith([6, 7], 'liked', expect.anything());
    expect(dataUpdateEvent).toHaveBeenCalledWith('songs/likes', [6, 7, 5]);
    expect(dataUpdateEvent).toHaveBeenCalledWith('songs/dislikes', [6]);
  });

  it('returns empty result when songIds is empty', async () => {
    const res = await setSongReaction([], 'disliked');

    expect(res).toEqual({
      liked: [],
      disliked: [],
      neutral: [],
      clearedLikes: [],
      clearedDislikes: []
    });
    expect(getSongReactions).not.toHaveBeenCalled();
    expect(updateSongReactions).not.toHaveBeenCalled();
  });
});
