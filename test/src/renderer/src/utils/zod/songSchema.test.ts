import { describe, expect, it, vi } from 'vitest';

vi.mock('@renderer/i18n', () => ({
  default: {
    t: (key: string) => key
  }
}));

import { resolveSongFilterOrder, resolveSongSortOrder } from '@renderer/utils/zod/songSchema';

describe('songSchema sort and filter resolution', () => {
  describe('resolveSongSortOrder', () => {
    it('prefers URL sort order over persisted sort order', () => {
      expect(resolveSongSortOrder('zToA', 'dateAddedDescending')).toBe('zToA');
    });

    it('uses persisted sort order when URL sort order is undefined', () => {
      expect(resolveSongSortOrder(undefined, 'dateAddedDescending')).toBe('dateAddedDescending');
    });

    it('falls back to aToZ when both URL and persisted sort orders are undefined', () => {
      expect(resolveSongSortOrder(undefined, undefined)).toBe('aToZ');
    });

    it('falls back to aToZ when persisted sort order is invalid', () => {
      expect(resolveSongSortOrder(undefined, 'invalidSortValue')).toBe('aToZ');
      expect(resolveSongSortOrder(undefined, null)).toBe('aToZ');
      expect(resolveSongSortOrder(undefined, 123)).toBe('aToZ');
    });
  });

  describe('resolveSongFilterOrder', () => {
    it('prefers URL filter order over persisted filter order', () => {
      expect(resolveSongFilterOrder('blacklistedSongs', 'whitelistedSongs')).toBe(
        'blacklistedSongs'
      );
    });

    it('uses persisted filter order when URL filter order is undefined', () => {
      expect(resolveSongFilterOrder(undefined, 'whitelistedSongs')).toBe('whitelistedSongs');
      expect(resolveSongFilterOrder(undefined, 'favorites')).toBe('favorites');
    });

    it('falls back to notSelected when both URL and persisted filter orders are undefined', () => {
      expect(resolveSongFilterOrder(undefined, undefined)).toBe('notSelected');
    });

    it('falls back to notSelected when persisted filter order is invalid', () => {
      expect(resolveSongFilterOrder(undefined, 'recentlyPlayed')).toBe('notSelected');
      expect(resolveSongFilterOrder(undefined, null)).toBe('notSelected');
      expect(resolveSongFilterOrder(undefined, 42)).toBe('notSelected');
    });
  });
});
