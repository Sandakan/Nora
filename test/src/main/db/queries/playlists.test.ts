import { describe, expect, it, vi } from 'vitest';

vi.mock('@db/db', () => ({
  db: {}
}));

vi.mock('@db/prepared', () => ({
  createPreparedQuery: (factory: (client: unknown) => unknown) => () => factory({})
}));

import { linkSongsWithPlaylist, reorderPlaylistSongsInDb } from '@main/db/queries/playlists';

describe('playlists queries', () => {
  describe('linkSongsWithPlaylist', () => {
    it('returns early without querying when songIds is empty', async () => {
      const trx = {
        select: vi.fn(),
        insert: vi.fn()
      } as unknown as DBTransaction;

      await linkSongsWithPlaylist([], 4, trx);

      expect(trx.select).not.toHaveBeenCalled();
      expect(trx.insert).not.toHaveBeenCalled();
    });

    it('appends new songs starting after MAX(position)', async () => {
      const valuesMock = vi.fn().mockResolvedValue(undefined);
      const trx = {
        select: vi.fn(() => ({
          from: () => ({
            where: vi.fn().mockResolvedValue([{ maxPosition: 4 }])
          })
        })),
        insert: vi.fn(() => ({
          values: valuesMock
        }))
      } as unknown as DBTransaction;

      await linkSongsWithPlaylist([101, 102], 7, trx);

      expect(valuesMock).toHaveBeenCalledWith([
        { playlistId: 7, songId: 101, position: 5 },
        { playlistId: 7, songId: 102, position: 6 }
      ]);
    });
  });

  describe('reorderPlaylistSongsInDb', () => {
    it('deduplicates, ignores foreign IDs, preserves missing IDs at end, and compacts positions', async () => {
      const updates: Array<{ position: number }> = [];
      const setMock = vi.fn((payload: { position: number }) => {
        updates.push({ position: payload.position });
        return {
          where: vi.fn().mockResolvedValue(undefined)
        };
      });

      const tx = {
        select: vi.fn(() => ({
          from: () => ({
            where: () => ({
              orderBy: vi
                .fn()
                .mockResolvedValue([{ songId: 1 }, { songId: 2 }, { songId: 3 }, { songId: 4 }])
            })
          })
        })),
        update: vi.fn(() => ({
          set: setMock
        }))
      };

      const trx = {
        transaction: vi.fn(async (cb: (innerTx: unknown) => Promise<void>) => cb(tx))
      } as unknown as DBTransaction;

      await reorderPlaylistSongsInDb(12, [3, 999, 1, 3], trx);

      expect(trx.transaction).toHaveBeenCalledTimes(1);
      expect(updates).toEqual([{ position: 0 }, { position: 1 }, { position: 2 }, { position: 3 }]);
    });

    it('skips updates when playlist has no existing songs', async () => {
      const updateMock = vi.fn();
      const tx = {
        select: vi.fn(() => ({
          from: () => ({
            where: () => ({
              orderBy: vi.fn().mockResolvedValue([])
            })
          })
        })),
        update: updateMock
      };

      const trx = {
        transaction: vi.fn(async (cb: (innerTx: unknown) => Promise<void>) => cb(tx))
      } as unknown as DBTransaction;

      await reorderPlaylistSongsInDb(12, [1, 2], trx);

      expect(updateMock).not.toHaveBeenCalled();
    });
  });
});
