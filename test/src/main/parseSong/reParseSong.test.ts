import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const {
  mockStat,
  mockCreateFromPath,
  mockGetSongByPath,
  mockUpdateSongByPath,
  mockConvertToSongData,
  mockPrepareArtworkFiles,
  mockPersistPreparedArtworks,
  mockCleanupPreparedArtworks,
  mockRemoveArtwork,
  mockRemoveManagedArtworkFilesByPaths,
  mockGetArtworkIdsOfSong,
  mockUnlinkAllArtworksFromSong,
  mockDeleteUnreferencedArtworks,
  mockLinkArtworksToSong,
  mockSendMessageToRenderer,
  mockDataUpdateEvent,
  mockTransaction,
  mockRemoveDeletedArtistDataOfSong,
  mockRemoveDeletedAlbumDataOfSong,
  mockRemoveDeletedGenreDataOfSong,
  mockRemoveDeletedArtworkDataOfSong,
  mockManageAlbumsOfParsedSong,
  mockManageArtistsOfParsedSong,
  mockManageAlbumArtistOfParsedSong,
  mockManageGenresOfParsedSong
} = vi.hoisted(() => ({
  mockStat: vi.fn(),
  mockCreateFromPath: vi.fn(),
  mockGetSongByPath: vi.fn(),
  mockUpdateSongByPath: vi.fn(),
  mockConvertToSongData: vi.fn(),
  mockPrepareArtworkFiles: vi.fn(),
  mockPersistPreparedArtworks: vi.fn(),
  mockCleanupPreparedArtworks: vi.fn(),
  mockRemoveArtwork: vi.fn(),
  mockRemoveManagedArtworkFilesByPaths: vi.fn(),
  mockGetArtworkIdsOfSong: vi.fn(),
  mockUnlinkAllArtworksFromSong: vi.fn(),
  mockDeleteUnreferencedArtworks: vi.fn(),
  mockLinkArtworksToSong: vi.fn(),
  mockSendMessageToRenderer: vi.fn(),
  mockDataUpdateEvent: vi.fn(),
  mockTransaction: vi.fn(),
  mockRemoveDeletedArtistDataOfSong: vi.fn(),
  mockRemoveDeletedAlbumDataOfSong: vi.fn(),
  mockRemoveDeletedGenreDataOfSong: vi.fn(),
  mockRemoveDeletedArtworkDataOfSong: vi.fn(),
  mockManageAlbumsOfParsedSong: vi.fn(),
  mockManageArtistsOfParsedSong: vi.fn(),
  mockManageAlbumArtistOfParsedSong: vi.fn(),
  mockManageGenresOfParsedSong: vi.fn()
}));

vi.mock('fs/promises', () => ({
  default: {
    stat: mockStat
  }
}));

vi.mock('node-taglib-sharp', () => ({
  File: {
    createFromPath: mockCreateFromPath
  }
}));

vi.mock('@main/db/db', () => ({
  db: {
    transaction: mockTransaction
  }
}));

vi.mock('@main/db/queries/songs', () => ({
  getSongByPath: mockGetSongByPath,
  updateSongByPath: mockUpdateSongByPath
}));

vi.mock('@main/db/queries/artworks', () => ({
  linkArtworksToSong: mockLinkArtworksToSong,
  getArtworkIdsOfSong: mockGetArtworkIdsOfSong,
  unlinkAllArtworksFromSong: mockUnlinkAllArtworksFromSong,
  deleteUnreferencedArtworks: mockDeleteUnreferencedArtworks
}));

vi.mock('@main/utils/convert', () => ({
  convertToSongData: mockConvertToSongData
}));

vi.mock('../../../../src/main/other/artworks', () => ({
  removeArtwork: mockRemoveArtwork,
  removeManagedArtworkFilesByPaths: mockRemoveManagedArtworkFilesByPaths,
  prepareArtworkFiles: mockPrepareArtworkFiles,
  persistPreparedArtworks: mockPersistPreparedArtworks,
  cleanupPreparedArtworks: mockCleanupPreparedArtworks
}));

vi.mock('../../../../src/main/other/generatePalette', () => ({
  generatePalettes: vi.fn()
}));

vi.mock('../../../../src/main/recommendations/featureIndexer', () => ({
  indexSongAudioFeatures: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('../../../../src/main/removeSongsFromLibrary', () => ({
  removeDeletedAlbumDataOfSong: mockRemoveDeletedAlbumDataOfSong,
  removeDeletedArtistDataOfSong: mockRemoveDeletedArtistDataOfSong,
  removeDeletedArtworkDataOfSong: mockRemoveDeletedArtworkDataOfSong,
  removeDeletedGenreDataOfSong: mockRemoveDeletedGenreDataOfSong
}));

vi.mock('../../../../src/main/parseSong/manageAlbumsOfParsedSong', () => ({
  default: mockManageAlbumsOfParsedSong
}));

vi.mock('../../../../src/main/parseSong/manageArtistsOfParsedSong', () => ({
  default: mockManageArtistsOfParsedSong
}));

vi.mock('../../../../src/main/parseSong/manageAlbumArtistOfParsedSong', () => ({
  default: mockManageAlbumArtistOfParsedSong
}));

vi.mock('../../../../src/main/parseSong/manageGenresOfParsedSong', () => ({
  default: mockManageGenresOfParsedSong
}));

vi.mock('../../../../src/main/main', () => ({
  dataUpdateEvent: mockDataUpdateEvent,
  sendMessageToRenderer: mockSendMessageToRenderer
}));

vi.mock('../../../../src/main/logger', () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn()
  }
}));

import reParseSong from '../../../../src/main/parseSong/reParseSong';

describe('reParseSong', () => {
  const songPath = '/music/test-track.mp3';
  const oldArtworkPaths = {
    isDefaultArtwork: false,
    artworkPath: 'nora://localfiles/old.webp',
    optimizedArtworkPath: 'nora://localfiles/old-optimized.webp'
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockTransaction.mockImplementation(async (callback) =>
      callback({
        delete: vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) }))
      })
    );
    mockGetSongByPath.mockResolvedValue({
      id: 10,
      title: 'Old Title',
      year: 2022,
      mbid: null,
      path: songPath
    });
    mockConvertToSongData.mockReturnValue({
      songId: 10,
      title: 'Old Title',
      path: songPath,
      isArtworkAvailable: true,
      artworkPaths: oldArtworkPaths
    });
    mockStat.mockResolvedValue({
      birthtime: new Date('2025-01-01T00:00:00Z'),
      mtime: new Date('2025-01-02T00:00:00Z')
    });
    mockCreateFromPath.mockReturnValue({
      tag: {
        title: 'New Title',
        year: 2026,
        performers: ['Artist A'],
        albumArtists: ['Artist A'],
        album: 'Album A',
        genres: ['Pop'],
        pictures: [{ data: { toByteArray: () => new Uint8Array([1, 2, 3]) } }],
        disc: 1,
        track: 1,
        beatsPerMinute: 120,
        replayGainTrackGain: Number.NaN,
        replayGainTrackPeak: Number.NaN,
        isCompilation: false
      },
      properties: {
        durationMilliseconds: 180_000,
        audioSampleRate: 44100,
        audioBitrate: 320,
        audioChannels: 2,
        bitsPerSample: 16
      }
    });
    mockUpdateSongByPath.mockResolvedValue([{ id: 10, year: 2026 }]);
    mockPrepareArtworkFiles.mockResolvedValue({
      isDefaultArtwork: false,
      artworkPath: 'nora://localfiles//cache/new.webp',
      optimizedArtworkPath: 'nora://localfiles//cache/new-optimized.webp',
      realArtworkPath: '/cache/new.webp',
      realOptimizedArtworkPath: '/cache/new-optimized.webp'
    });
    mockPersistPreparedArtworks.mockResolvedValue([{ id: 99, path: '/cache/new.webp' }]);
    mockCleanupPreparedArtworks.mockResolvedValue(undefined);
    mockLinkArtworksToSong.mockResolvedValue([]);
    mockRemoveArtwork.mockResolvedValue(undefined);
    mockRemoveDeletedArtistDataOfSong.mockResolvedValue(undefined);
    mockRemoveDeletedAlbumDataOfSong.mockResolvedValue(undefined);
    mockRemoveDeletedGenreDataOfSong.mockResolvedValue(undefined);
    mockRemoveDeletedArtworkDataOfSong.mockResolvedValue(undefined);
    mockManageAlbumsOfParsedSong.mockResolvedValue({ relevantAlbum: { id: 1 } });
    mockManageArtistsOfParsedSong.mockResolvedValue({ newArtists: [], relevantArtists: [] });
    mockManageAlbumArtistOfParsedSong.mockResolvedValue({
      newAlbumArtists: [],
      relevantAlbumArtists: []
    });
    mockManageGenresOfParsedSong.mockResolvedValue({ newGenres: [], relevantGenres: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('commits new artwork and awaits DB update before removing old artwork, surviving EBUSY cleanup', async () => {
    const callOrder: string[] = [];

    mockPrepareArtworkFiles.mockImplementation(async () => {
      callOrder.push('prepareArtworkFiles');
      return {
        isDefaultArtwork: false,
        artworkPath: 'nora://localfiles//cache/new.webp',
        optimizedArtworkPath: 'nora://localfiles//cache/new-optimized.webp',
        realArtworkPath: '/cache/new.webp',
        realOptimizedArtworkPath: '/cache/new-optimized.webp'
      };
    });
    mockUpdateSongByPath.mockImplementation(async () => {
      callOrder.push('updateSongByPath');
      return [{ id: 10, year: 2026 }];
    });
    mockPersistPreparedArtworks.mockImplementation(async () => {
      callOrder.push('persistPreparedArtworks');
      return [{ id: 99, path: '/cache/new.webp' }];
    });
    mockGetArtworkIdsOfSong.mockResolvedValue([{ artworkId: 50 }]);
    mockUnlinkAllArtworksFromSong.mockResolvedValue(undefined);
    mockDeleteUnreferencedArtworks.mockImplementation(async () => [
      { id: 50, path: '/cache/old.webp' }
    ]);
    mockRemoveManagedArtworkFilesByPaths.mockImplementation(async () => {
      callOrder.push('removeManagedArtworkFilesByPaths');
      throw new Error('EBUSY: resource busy or locked');
    });

    const result = await reParseSong(songPath);

    expect(result).toBeDefined();
    expect(callOrder).toEqual([
      'prepareArtworkFiles',
      'updateSongByPath',
      'persistPreparedArtworks',
      'removeManagedArtworkFilesByPaths'
    ]);
    expect(mockSendMessageToRenderer).toHaveBeenCalledWith({
      messageCode: 'SONG_REPARSE_SUCCESS',
      data: { title: 'New Title' }
    });
  });

  test('does not delete old artwork when metadata read fails permanently', async () => {
    mockCreateFromPath.mockImplementation(() => {
      throw new Error('Unsupported format');
    });

    const result = await reParseSong(songPath);

    expect(result).toBeUndefined();
    expect(mockRemoveArtwork).not.toHaveBeenCalled();
    expect(mockSendMessageToRenderer).toHaveBeenCalledWith({
      messageCode: 'SONG_REPARSE_FAILED'
    });
  });

  test('retries transient MPEG audio header not found error before succeeding', async () => {
    vi.useFakeTimers();
    const validTagFile = mockCreateFromPath();

    mockCreateFromPath.mockReset();
    mockCreateFromPath
      .mockImplementationOnce(() => {
        throw new Error('MPEG audio header not found');
      })
      .mockReturnValue(validTagFile);

    mockGetArtworkIdsOfSong.mockResolvedValue([{ artworkId: 50 }]);
    mockUnlinkAllArtworksFromSong.mockResolvedValue(undefined);
    mockDeleteUnreferencedArtworks.mockResolvedValue([]);

    const promise = reParseSong(songPath);
    await vi.advanceTimersByTimeAsync(500);

    const result = await promise;
    expect(result).toBeDefined();
    expect(mockCreateFromPath).toHaveBeenCalledTimes(2);
    expect(mockSendMessageToRenderer).toHaveBeenCalledWith({
      messageCode: 'SONG_REPARSE_SUCCESS',
      data: { title: 'New Title' }
    });
  });

  test('deduplicates concurrent reParseSong calls for the same path', async () => {
    let resolveSongQuery!: (value: unknown) => void;
    mockGetSongByPath.mockReturnValue(
      new Promise((resolve) => {
        resolveSongQuery = resolve;
      })
    );

    const first = reParseSong(songPath);
    const second = reParseSong(songPath);

    expect(first).toBe(second);

    resolveSongQuery({
      id: 10,
      title: 'Old Title',
      year: 2022,
      mbid: null,
      path: songPath
    });

    await Promise.all([first, second]);
    expect(mockGetSongByPath).toHaveBeenCalledTimes(1);
  });

  test('cleans up prepared artworks and preserves old artwork when DB transaction fails', async () => {
    const prepared = {
      isDefaultArtwork: false,
      artworkPath: 'nora://localfiles//cache/new.webp',
      optimizedArtworkPath: 'nora://localfiles//cache/new-optimized.webp',
      realArtworkPath: '/cache/new.webp',
      realOptimizedArtworkPath: '/cache/new-optimized.webp'
    };
    mockPrepareArtworkFiles.mockResolvedValue(prepared);
    mockTransaction.mockRejectedValueOnce(new Error('DB failure'));

    const result = await reParseSong(songPath);

    expect(result).toBeUndefined();
    expect(mockCleanupPreparedArtworks).toHaveBeenCalledWith(prepared);
    expect(mockRemoveArtwork).not.toHaveBeenCalled();
  });
});
