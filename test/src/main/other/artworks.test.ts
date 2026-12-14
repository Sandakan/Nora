import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const {
  mockStat,
  mockMkdir,
  mockUnlink,
  mockSaveArtworks,
  mockDeleteArtworks,
  mockSharpInstance,
  mockSharp,
  mockToFile
} = vi.hoisted(() => {
  const toFile = vi.fn();
  const instance = {
    webp: vi.fn(),
    resize: vi.fn(),
    toFile
  };
  instance.webp.mockReturnValue(instance);
  instance.resize.mockReturnValue(instance);

  return {
    mockStat: vi.fn(),
    mockMkdir: vi.fn(),
    mockUnlink: vi.fn(),
    mockSaveArtworks: vi.fn(),
    mockDeleteArtworks: vi.fn(),
    mockSharpInstance: instance,
    mockSharp: vi.fn(() => instance),
    mockToFile: toFile
  };
});

vi.mock('fs/promises', () => ({
  default: {
    stat: mockStat,
    mkdir: mockMkdir,
    unlink: mockUnlink
  }
}));

vi.mock('fs', () => ({
  default: {
    existsSync: vi.fn(() => false),
    readdirSync: vi.fn(() => []),
    unlinkSync: vi.fn()
  }
}));

vi.mock('sharp', () => ({
  default: mockSharp
}));

vi.mock('@main/db/db', () => ({
  db: {}
}));

vi.mock('@main/db/queries/artworks', () => ({
  saveArtworks: mockSaveArtworks,
  deleteArtworks: mockDeleteArtworks
}));

vi.mock('../../../../src/main/filesystem', () => ({
  DEFAULT_ARTWORK_SAVE_LOCATION: '/cache/song_covers',
  DEFAULT_FILE_URL: 'nora://localfiles'
}));

vi.mock('../../../../src/main/fs/resolveFilePaths', () => ({
  removeDefaultAppProtocolFromFilePath: (targetPath: string) =>
    targetPath.replace(/^nora:\/\/?localfiles\/?/i, '')
}));

vi.mock('../../../../src/main/logger', () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn()
  }
}));

vi.mock('../../../../src/main/utils/randomId', () => ({
  generateRandomId: vi.fn(() => 'art123')
}));

vi.mock('../../../../src/renderer/src/assets/images/webp/album_cover_default.webp?asset', () => ({
  default: '/defaults/album.webp'
}));

vi.mock(
  '../../../../src/renderer/src/assets/images/webp/playlist_cover_default.webp?asset',
  () => ({
    default: '/defaults/playlist.webp'
  })
);

vi.mock('../../../../src/renderer/src/assets/images/webp/song_cover_default.webp?asset', () => ({
  default: '/defaults/song.webp'
}));

import { removeArtwork, removeArtworks, storeArtworks } from '../../../../src/main/other/artworks';

describe('artworks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStat.mockResolvedValue({});
    mockMkdir.mockResolvedValue(undefined);
    mockUnlink.mockResolvedValue(undefined);
    mockSaveArtworks.mockImplementation(async (entries) => entries);
    mockDeleteArtworks.mockResolvedValue([]);
    mockToFile.mockResolvedValue(undefined);
    mockSharpInstance.webp.mockReturnValue(mockSharpInstance);
    mockSharpInstance.resize.mockReturnValue(mockSharpInstance);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('storeArtworks awaits both optimized and full-resolution artwork writes', async () => {
    let resolveFullRes!: () => void;
    const fullResPromise = new Promise<void>((resolve) => {
      resolveFullRes = resolve;
    });

    mockToFile
      .mockResolvedValueOnce(undefined) // optimized
      .mockReturnValueOnce(fullResPromise); // full-res

    let resolved = false;
    const storePromise = storeArtworks('songs', Buffer.from([1, 2, 3])).then((result) => {
      resolved = true;
      return result;
    });

    await vi.waitFor(() => {
      expect(mockToFile).toHaveBeenCalledTimes(2);
    });
    expect(resolved).toBe(false);

    resolveFullRes();
    const saved = await storePromise;
    expect(resolved).toBe(true);
    expect(saved).toHaveLength(2);
  });

  test('storeArtworks removes optimized file and falls back to default when full-res write fails', async () => {
    mockToFile
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('disk write failure'));

    const saved = await storeArtworks('songs', Buffer.from([1, 2, 3]));

    expect(mockUnlink).toHaveBeenCalledWith(expect.stringContaining('art123-optimized.webp'));
    expect(saved[0].path).toBe('/defaults/song.webp');
    expect(saved[1].path).toBe('/defaults/song.webp');
  });

  test('removeArtwork retries transient EBUSY errors before succeeding', async () => {
    vi.useFakeTimers();
    const ebusyError = Object.assign(new Error('EBUSY: resource busy or locked'), {
      code: 'EBUSY'
    });

    mockUnlink
      .mockResolvedValueOnce(undefined) // full-res
      .mockRejectedValueOnce(ebusyError) // optimized attempt 1
      .mockResolvedValueOnce(undefined); // optimized attempt 2

    const promise = removeArtwork({
      isDefaultArtwork: false,
      artworkPath: 'nora://localfiles//cache/song_covers/art123.webp',
      optimizedArtworkPath: 'nora://localfiles//cache/song_covers/art123-optimized.webp'
    });

    await vi.advanceTimersByTimeAsync(100);
    await expect(promise).resolves.toBeUndefined();
    expect(mockUnlink).toHaveBeenCalledTimes(3);
  });

  test('removeArtworks awaits all returned unlink promises', async () => {
    let resolveUnlink!: () => void;
    const pendingUnlink = new Promise<void>((resolve) => {
      resolveUnlink = resolve;
    });

    mockDeleteArtworks.mockResolvedValue([{ path: '/cache/song_covers/a.webp' }]);
    mockUnlink.mockReturnValueOnce(pendingUnlink);

    let finished = false;
    const promise = removeArtworks([1]).then(() => {
      finished = true;
      return undefined;
    });

    await vi.waitFor(() => {
      expect(mockUnlink).toHaveBeenCalledTimes(1);
    });
    expect(finished).toBe(false);

    resolveUnlink();
    await promise;
    expect(finished).toBe(true);
  });
});
