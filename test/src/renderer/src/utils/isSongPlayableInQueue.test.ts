import { isSongPlayableInQueue } from '@renderer/utils/isSongPlayableInQueue';
import { describe, expect, it } from 'vitest';

describe('isSongPlayableInQueue', () => {
  it('allows neutral and liked songs that are not blacklisted', () => {
    expect(isSongPlayableInQueue({ isBlacklisted: false, reaction: 'neutral' })).toBe(true);
    expect(isSongPlayableInQueue({ isBlacklisted: false, reaction: 'liked' })).toBe(true);
  });

  it('excludes disliked songs and blacklisted songs', () => {
    expect(isSongPlayableInQueue({ isBlacklisted: false, reaction: 'disliked' })).toBe(false);
    expect(isSongPlayableInQueue({ isBlacklisted: true, reaction: 'neutral' })).toBe(false);
    expect(isSongPlayableInQueue({ isBlacklisted: true, reaction: 'liked' })).toBe(false);
  });
});
