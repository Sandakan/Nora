import { beforeEach, describe, expect, test, vi } from 'vitest';

const { mockCreateGenre, mockGetGenreWithTitle, mockLinkArtworksToGenre, mockLinkSongToGenre } =
  vi.hoisted(() => ({
    mockCreateGenre: vi.fn(),
    mockGetGenreWithTitle: vi.fn(),
    mockLinkArtworksToGenre: vi.fn(),
    mockLinkSongToGenre: vi.fn()
  }));

vi.mock('@main/db/queries/artworks', () => ({
  linkArtworksToGenre: mockLinkArtworksToGenre
}));

vi.mock('@main/db/queries/genres', () => ({
  createGenre: mockCreateGenre,
  getGenreWithTitle: mockGetGenreWithTitle,
  linkSongToGenre: mockLinkSongToGenre
}));

import manageGenresOfParsedSong from '@main/parseSong/manageGenresOfParsedSong';

describe('manageGenresOfParsedSong', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetGenreWithTitle.mockResolvedValue(undefined);
    mockLinkArtworksToGenre.mockResolvedValue(undefined);
    mockLinkSongToGenre.mockResolvedValue(undefined);

    let nextGenreId = 1;
    mockCreateGenre.mockImplementation(async (data: { name: string }) => ({
      id: nextGenreId++,
      name: data.name,
      nameCI: data.name.toLowerCase()
    }));
  });

  test('normalizes comma and semicolon delimited genres and deduplicates case-insensitively', async () => {
    const result = await manageGenresOfParsedSong(
      {
        songId: 10,
        artworkId: 20,
        songGenres: ['Japanese, Anime; J-Pop', 'anime', 'R&B/Soul', ' , ; ']
      },
      {} as DBTransaction
    );

    expect(mockCreateGenre).toHaveBeenCalledTimes(4);
    expect(mockCreateGenre).toHaveBeenNthCalledWith(1, { name: 'Japanese' }, expect.anything());
    expect(mockCreateGenre).toHaveBeenNthCalledWith(2, { name: 'Anime' }, expect.anything());
    expect(mockCreateGenre).toHaveBeenNthCalledWith(3, { name: 'J-Pop' }, expect.anything());
    expect(mockCreateGenre).toHaveBeenNthCalledWith(4, { name: 'R&B/Soul' }, expect.anything());
    expect(mockLinkSongToGenre).toHaveBeenCalledTimes(4);
    expect(result.newGenres).toHaveLength(4);
    expect(result.relevantGenres).toHaveLength(4);
  });

  test('does not link the same existing genre id twice for one song', async () => {
    mockGetGenreWithTitle.mockResolvedValue({ id: 7, name: 'Rock', nameCI: 'rock' });

    const result = await manageGenresOfParsedSong(
      {
        songId: 10,
        artworkId: 20,
        songGenres: ['Rock', 'rock; ROCK']
      },
      {} as DBTransaction
    );

    expect(mockCreateGenre).not.toHaveBeenCalled();
    expect(mockLinkSongToGenre).toHaveBeenCalledTimes(1);
    expect(mockLinkSongToGenre).toHaveBeenCalledWith(7, 10, expect.anything());
    expect(result.newGenres).toEqual([]);
    expect(result.relevantGenres).toEqual([{ id: 7, name: 'Rock', nameCI: 'rock' }]);
  });
});
