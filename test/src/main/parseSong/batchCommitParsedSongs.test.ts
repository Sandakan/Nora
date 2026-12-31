import { beforeEach, describe, expect, test, vi } from 'vitest';

const {
  mockCreateGenre,
  mockGetGenreWithTitle,
  mockLinkSongToGenre,
  mockLinkArtworksToGenre,
  mockSaveSong,
  mockPersistPreparedArtworks,
  mockLinkArtworksToSong
} = vi.hoisted(() => ({
  mockCreateGenre: vi.fn(),
  mockGetGenreWithTitle: vi.fn(),
  mockLinkSongToGenre: vi.fn(),
  mockLinkArtworksToGenre: vi.fn(),
  mockSaveSong: vi.fn(),
  mockPersistPreparedArtworks: vi.fn(),
  mockLinkArtworksToSong: vi.fn()
}));

vi.mock('@main/db/db', () => ({
  db: {
    transaction: vi.fn(async (callback: (trx: object) => Promise<void>) => callback({}))
  }
}));

vi.mock('@main/db/queries/albums', () => ({
  createAlbum: vi.fn(),
  getAlbumWithTitle: vi.fn(),
  linkSongToAlbum: vi.fn(),
  updateAlbumMbid: vi.fn()
}));

vi.mock('@main/db/queries/artists', () => ({
  createArtist: vi.fn(),
  getArtistWithName: vi.fn(),
  linkSongToArtist: vi.fn(),
  updateArtistMbid: vi.fn()
}));

vi.mock('@main/db/queries/artworks', () => ({
  getArtworksByPaths: vi.fn().mockResolvedValue([]),
  linkArtworksToAlbum: vi.fn(),
  linkArtworksToArtist: vi.fn(),
  linkArtworksToGenre: mockLinkArtworksToGenre,
  linkArtworksToSong: mockLinkArtworksToSong
}));

vi.mock('@main/db/queries/genres', () => ({
  createGenre: mockCreateGenre,
  getGenreWithTitle: mockGetGenreWithTitle,
  linkSongToGenre: mockLinkSongToGenre
}));

vi.mock('@main/db/queries/songs', () => ({
  saveSong: mockSaveSong
}));

vi.mock('@main/filesystem', () => ({
  DEFAULT_FILE_URL: 'nora://localFiles/'
}));

vi.mock('@main/logger', () => ({
  default: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

vi.mock('@main/other/artworks', () => ({
  cleanupPreparedArtworks: vi.fn(),
  getDefaultArtworkPaths: vi.fn(() => ({
    isDefaultArtwork: true,
    wasNewlyWritten: false,
    newlyWrittenPaths: [],
    artworkPath: 'default.webp',
    optimizedArtworkPath: 'default-opt.webp',
    realArtworkPath: '/default.webp',
    realOptimizedArtworkPath: '/default-opt.webp'
  })),
  persistPreparedArtworks: mockPersistPreparedArtworks,
  releaseArtworkPaths: vi.fn(),
  retainArtworkPaths: vi.fn()
}));

vi.mock('@main/other/generatePalette', () => ({
  savePalette: vi.fn()
}));

vi.mock('@main/parseSong/manageAlbumArtistOfParsedSong', () => ({
  default: vi.fn()
}));

import {
  commitParsedSongsBatch,
  createBatchImportCache
} from '@main/parseSong/batchCommitParsedSongs';
import type { ParsedSongBatchItem } from '@main/workers/parseWorkerTypes';

const createBatchItem = (genres: string[], songPath = '/music/test.mp3'): ParsedSongBatchItem => ({
  folderId: 1,
  payload: {
    songPath,
    songInfo: {
      title: 'Test Song',
      duration: 180,
      path: songPath,
      fileCreatedAtMs: 1_700_000_000_000,
      fileModifiedAtMs: 1_700_000_000_000
    },
    artists: [],
    albumArtists: [],
    genres,
    artwork: { kind: 'default' }
  }
});

describe('batchCommitParsedSongs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSaveSong.mockResolvedValue({ id: 101, year: undefined });
    mockPersistPreparedArtworks.mockResolvedValue([{ id: 10, path: '/default.webp' }]);
    mockLinkArtworksToSong.mockResolvedValue(undefined);
    mockLinkArtworksToGenre.mockResolvedValue(undefined);
    mockLinkSongToGenre.mockResolvedValue(undefined);
    mockGetGenreWithTitle.mockResolvedValue(undefined);

    let nextGenreId = 1;
    mockCreateGenre.mockImplementation(async (data: { name: string }) => ({
      id: nextGenreId++,
      name: data.name,
      nameCI: data.name.toLowerCase()
    }));
  });

  test('splits comma and semicolon delimited genres and deduplicates case-insensitively', async () => {
    const cache = createBatchImportCache();
    const res = await commitParsedSongsBatch(
      [createBatchItem(['Japanese, Anime; Drum & Bass', 'anime', 'R&B/Soul', ' , ; '])],
      cache
    );

    expect(res.failedItems).toEqual([]);
    expect(mockCreateGenre).toHaveBeenCalledTimes(4);
    expect(mockCreateGenre).toHaveBeenNthCalledWith(1, { name: 'Japanese' }, expect.anything());
    expect(mockCreateGenre).toHaveBeenNthCalledWith(2, { name: 'Anime' }, expect.anything());
    expect(mockCreateGenre).toHaveBeenNthCalledWith(3, { name: 'Drum & Bass' }, expect.anything());
    expect(mockCreateGenre).toHaveBeenNthCalledWith(4, { name: 'R&B/Soul' }, expect.anything());
    expect(mockLinkSongToGenre).toHaveBeenCalledTimes(4);
    expect(res.newGenreIds).toEqual([1, 2, 3, 4]);
    expect(res.genreIds).toEqual([1, 2, 3, 4]);
  });

  test('does not link the same existing genre id twice for one song', async () => {
    mockGetGenreWithTitle.mockResolvedValue({ id: 42, name: 'Rock', nameCI: 'rock' });

    const cache = createBatchImportCache();
    const res = await commitParsedSongsBatch([createBatchItem(['Rock', 'rock', ' ROCK '])], cache);

    expect(res.failedItems).toEqual([]);
    expect(mockCreateGenre).not.toHaveBeenCalled();
    expect(mockLinkSongToGenre).toHaveBeenCalledTimes(1);
    expect(mockLinkSongToGenre).toHaveBeenCalledWith(42, 101, expect.anything());
    expect(res.genreIds).toEqual([42]);
  });
});
