import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const {
  mockStat,
  mockMkdir,
  mockUnlink,
  mockAccess,
  mockRename,
  mockReaddir,
  mockSaveArtworks,
  mockDeleteArtworks,
  mockGetArtworksByPaths,
  mockSharpInstance,
  mockSharp,
  mockToFile
} = vi.hoisted(() => {
  const toFile = vi.fn();
  const instance = {
    clone: vi.fn(),
    webp: vi.fn(),
    resize: vi.fn(),
    toFile
  };
  instance.clone.mockReturnValue(instance);
  instance.webp.mockReturnValue(instance);
  instance.resize.mockReturnValue(instance);

  return {
    mockStat: vi.fn(),
    mockMkdir: vi.fn(),
    mockUnlink: vi.fn(),
    mockAccess: vi.fn(),
    mockRename: vi.fn(),
    mockReaddir: vi.fn(),
    mockSaveArtworks: vi.fn(),
    mockDeleteArtworks: vi.fn(),
    mockGetArtworksByPaths: vi.fn(),
    mockSharpInstance: instance,
    mockSharp: vi.fn(() => instance),
    mockToFile: toFile
  };
});

vi.mock('fs/promises', () => ({
  default: {
    stat: mockStat,
    mkdir: mockMkdir,
    readdir: mockReaddir,
    unlink: mockUnlink,
    access: mockAccess,
    rename: mockRename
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
  deleteArtworks: mockDeleteArtworks,
  getArtworksByPaths: mockGetArtworksByPaths
}));

vi.mock('../../../../src/main/filesystem', () => ({
  DEFAULT_ARTWORK_SAVE_LOCATION: '/cache/song_covers',
  DEFAULT_FILE_URL: 'nora://localfiles'
}));

vi.mock('../../../../src/main/fs/resolveFilePaths', () => ({
  removeDefaultAppProtocolFromFilePath: (targetPath: string) =>
    targetPath.replace(/^nora:\/\/?localfiles\/?/i, ''),
  isDefaultArtworkPath: (targetPath: string) =>
    targetPath.includes('/defaults/') || targetPath.includes('default')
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

import {
  cleanupPreparedArtworks,
  cleanupStaleArtworkTempFiles,
  persistPreparedArtworks,
  prepareArtworkFiles,
  releaseArtworkPaths,
  removeArtwork,
  removeArtworks,
  retainArtworkPaths,
  storeArtworks
} from '../../../../src/main/other/artworks';

describe('artworks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStat.mockResolvedValue({});
    mockMkdir.mockResolvedValue(undefined);
    mockUnlink.mockResolvedValue(undefined);
    mockAccess.mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }));
    mockRename.mockResolvedValue(undefined);
    mockSaveArtworks.mockImplementation(async (entries) => entries);
    mockGetArtworksByPaths.mockResolvedValue([]);
    mockDeleteArtworks.mockResolvedValue([]);
    mockToFile.mockResolvedValue(undefined);
    mockSharpInstance.clone.mockReturnValue(mockSharpInstance);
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

    expect(mockUnlink).toHaveBeenCalledWith(expect.stringContaining('-optimized.tmp.webp'));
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

  test('prepareArtworkFiles decodes once with clone and caps full-res encoding at 1000px with effort 0', async () => {
    const buffer = Buffer.from([1, 2, 3]);
    const prepared = await prepareArtworkFiles('songs', buffer);

    expect(prepared.isDefaultArtwork).toBe(false);
    expect(mockSharp).toHaveBeenCalledTimes(1);
    expect(mockSharp).toHaveBeenCalledWith(buffer, { animated: true });
    expect(mockSharpInstance.clone).toHaveBeenCalledTimes(2);
    expect(mockSharpInstance.resize).toHaveBeenCalledWith(50, 50);
    expect(mockSharpInstance.webp).toHaveBeenCalledWith({ quality: 50, effort: 0 });
    expect(mockSharpInstance.resize).toHaveBeenCalledWith(1000, 1000, {
      fit: 'inside',
      withoutEnlargement: true
    });
    expect(mockSharpInstance.webp).toHaveBeenCalledWith({ effort: 0 });
  });

  test('persistPreparedArtworks and cleanupPreparedArtworks handle DB persistence and rollback cleanup', async () => {
    const prepared = await prepareArtworkFiles('songs', Buffer.from([1, 2, 3]));
    const persisted = await persistPreparedArtworks(prepared);

    expect(persisted).toHaveLength(2);
    await cleanupPreparedArtworks(prepared);
    expect(mockUnlink).toHaveBeenCalledWith(prepared.realArtworkPath);
    expect(mockUnlink).toHaveBeenCalledWith(prepared.realOptimizedArtworkPath);
  });

  test('removeArtwork and removeArtworks refuse to unlink default or unmanaged artwork paths', async () => {
    await removeArtwork({
      isDefaultArtwork: false,
      artworkPath: 'nora://localfiles//defaults/song.webp',
      optimizedArtworkPath: 'nora://localfiles//other/location/custom.webp'
    });

    mockDeleteArtworks.mockResolvedValue([
      { path: '/defaults/song.webp' },
      { path: '/outside/folder/song.webp' }
    ]);
    await removeArtworks([1, 2]);

    expect(mockUnlink).not.toHaveBeenCalled();
  });

  test('cleanupPreparedArtworks skips files held by active pending refs or committed DB rows', async () => {
    const prepared = await prepareArtworkFiles('songs', Buffer.from([7, 8, 9]));
    mockUnlink.mockClear();

    retainArtworkPaths([prepared.realArtworkPath]);
    mockGetArtworksByPaths.mockResolvedValueOnce([{ path: prepared.realOptimizedArtworkPath }]);

    try {
      await cleanupPreparedArtworks(prepared);
      expect(mockUnlink).not.toHaveBeenCalled();
    } finally {
      releaseArtworkPaths([prepared.realArtworkPath]);
    }
  });

  test('cleanupStaleArtworkTempFiles preserves current-PID temp files', async () => {
    mockReaddir.mockResolvedValueOnce([
      `abc.${process.pid}.1.tmp.webp`,
      'def.999999.2.tmp.webp',
      'keep.webp'
    ]);
    mockUnlink.mockClear();

    const removed = await cleanupStaleArtworkTempFiles('/cache/song_covers');
    expect(removed).toBe(1);
    expect(mockUnlink).toHaveBeenCalledTimes(1);
    expect(mockUnlink).toHaveBeenCalledWith(expect.stringContaining('def.999999.2.tmp.webp'));
  });
});
