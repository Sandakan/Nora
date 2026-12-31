import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@main/db/queries/playlists', () => ({
  getPlaylistById: vi.fn(),
  reorderPlaylistSongsInDb: vi.fn().mockResolvedValue(undefined)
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

import { getPlaylistById, reorderPlaylistSongsInDb } from '@main/db/queries/playlists';

import reorderPlaylistSongs from '../../../../src/main/core/reorderPlaylistSongs';
import { dataUpdateEvent } from '../../../../src/main/main';

describe('reorderPlaylistSongs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reorders songs and emits playlists/updatedPlaylist when playlist exists', async () => {
    vi.mocked(getPlaylistById).mockResolvedValueOnce({
      id: 7,
      name: 'Road Trip'
    } as Awaited<ReturnType<typeof getPlaylistById>>);

    await reorderPlaylistSongs(7, [30, 10, 20]);

    expect(getPlaylistById).toHaveBeenCalledWith(7);
    expect(reorderPlaylistSongsInDb).toHaveBeenCalledWith(7, [30, 10, 20]);
    expect(dataUpdateEvent).toHaveBeenCalledWith('playlists/updatedPlaylist');
  });

  it('throws and does not emit event when playlist does not exist', async () => {
    vi.mocked(getPlaylistById).mockResolvedValueOnce(undefined);

    await expect(reorderPlaylistSongs(999, [1, 2])).rejects.toThrow(
      'Playlist not found with the provided ID. 999'
    );
    expect(reorderPlaylistSongsInDb).not.toHaveBeenCalled();
    expect(dataUpdateEvent).not.toHaveBeenCalled();
  });
});
