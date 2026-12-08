import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const {
  mockGetRootFolders,
  mockGetAllFolders,
  mockUpsertFoldersBatch,
  mockDeleteFoldersByIds,
  mockDbFrom,
  mockTryToParseSong,
  mockReParseSong,
  mockRemoveSongsFromLibrary,
  mockRemoveMusicFolder,
  mockGeneratePalettes,
  mockGetUnparsableSongs,
  mockRemoveUnparsableSongByPath,
  mockDataUpdateEvent
} = vi.hoisted(() => ({
  mockGetRootFolders: vi.fn(),
  mockGetAllFolders: vi.fn(),
  mockUpsertFoldersBatch: vi.fn(),
  mockDeleteFoldersByIds: vi.fn(),
  mockDbFrom: vi.fn(),
  mockTryToParseSong: vi.fn(),
  mockReParseSong: vi.fn(),
  mockRemoveSongsFromLibrary: vi.fn(),
  mockRemoveMusicFolder: vi.fn(),
  mockGeneratePalettes: vi.fn(),
  mockGetUnparsableSongs: vi.fn(),
  mockRemoveUnparsableSongByPath: vi.fn(),
  mockDataUpdateEvent: vi.fn()
}));

vi.mock('@main/db/db', () => ({
  db: {
    select: () => ({ from: mockDbFrom })
  }
}));

vi.mock('@main/db/queries/folders', () => ({
  getRootFolders: mockGetRootFolders,
  getAllFolders: mockGetAllFolders,
  upsertFoldersBatch: mockUpsertFoldersBatch,
  deleteFoldersByIds: mockDeleteFoldersByIds
}));

vi.mock('@main/db/queries/unparsableSongs', () => ({
  getUnparsableSongs: mockGetUnparsableSongs,
  removeUnparsableSongByPath: mockRemoveUnparsableSongByPath
}));

vi.mock('../../../../src/main/main', () => ({
  dataUpdateEvent: mockDataUpdateEvent
}));

vi.mock('@main/db/schema', () => ({
  songs: {
    id: 'id',
    path: 'path',
    fileModifiedAt: 'file_modified_at',
    folderId: 'folder_id'
  }
}));

vi.mock('../../../../src/main/logger', () => ({
  default: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

vi.mock('../../../../src/main/parseSong/parseSong', () => ({
  tryToParseSong: mockTryToParseSong
}));

vi.mock('../../../../src/main/parseSong/reParseSong', () => ({
  default: mockReParseSong
}));

vi.mock('../../../../src/main/removeSongsFromLibrary', () => ({
  default: mockRemoveSongsFromLibrary
}));

vi.mock('../../../../src/main/core/removeMusicFolder', () => ({
  default: mockRemoveMusicFolder
}));

vi.mock('../../../../src/main/other/generatePalette', () => ({
  generatePalettes: mockGeneratePalettes
}));

import { reconcileLibraryFolders } from '../../../../src/main/fs/reconcileLibraryFolders';

describe('reconcileLibraryFolders', () => {
  const tempDirs: string[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUnparsableSongs.mockResolvedValue([]);
    mockRemoveUnparsableSongByPath.mockResolvedValue(false);
    mockUpsertFoldersBatch.mockImplementation(
      async (folders: Array<{ path: string; isRoot?: boolean }>) =>
        folders.map((f, idx) => ({
          id: 100 + idx,
          path: f.path,
          name: path.basename(f.path),
          isRoot: !!f.isRoot
        }))
    );
  });

  afterEach(async () => {
    await Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
    tempDirs.length = 0;
  });

  test('detects added (in empty/nested folder), modified, and deleted songs in one pass', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nora-reconcile-'));
    tempDirs.push(root);

    const newAlbumDir = path.join(root, 'Artist', 'New Album');
    await fs.mkdir(newAlbumDir, { recursive: true });

    const addedSong = path.join(newAlbumDir, 'added.mp3');
    const modifiedSong = path.join(root, 'modified.flac');
    const unchangedSong = path.join(root, 'unchanged.mp3');
    const deletedSong = path.join(root, 'deleted.mp3');

    await fs.writeFile(addedSong, 'new');
    await fs.writeFile(modifiedSong, 'mod');
    await fs.writeFile(unchangedSong, 'same');

    const unchangedStat = await fs.stat(unchangedSong);
    const modStat = await fs.stat(modifiedSong);

    mockGetRootFolders.mockResolvedValue([
      { id: 1, path: root, name: path.basename(root), isRoot: true }
    ]);
    mockGetAllFolders.mockResolvedValue([
      { id: 1, path: root, name: path.basename(root), isRoot: true },
      { id: 2, path: path.join(root, 'GoneSubfolder'), name: 'GoneSubfolder', isRoot: false }
    ]);

    mockDbFrom.mockResolvedValue([
      { id: 10, path: unchangedSong, fileModifiedAt: unchangedStat.mtime, folderId: 1 },
      { id: 11, path: modifiedSong, fileModifiedAt: new Date(modStat.mtimeMs - 5000), folderId: 1 },
      { id: 12, path: deletedSong, fileModifiedAt: new Date(), folderId: 1 }
    ]);

    await reconcileLibraryFolders();

    expect(mockDeleteFoldersByIds).toHaveBeenCalledWith([2]);
    expect(mockRemoveSongsFromLibrary).toHaveBeenCalledWith([deletedSong], expect.any(AbortSignal));
    expect(mockReParseSong).toHaveBeenCalledWith(modifiedSong);
    expect(mockTryToParseSong).toHaveBeenCalledWith(addedSong, 101, false, false, true, undefined);
  });

  test('auto-removes missing root folders', async () => {
    const missingRoot = path.join(os.tmpdir(), 'nora-nonexistent-root-12345');
    mockGetRootFolders.mockResolvedValue([
      { id: 9, path: missingRoot, name: 'missing', isRoot: true }
    ]);
    mockGetAllFolders.mockResolvedValue([
      { id: 9, path: missingRoot, name: 'missing', isRoot: true }
    ]);
    mockDbFrom.mockResolvedValue([]);

    await reconcileLibraryFolders();

    expect(mockRemoveMusicFolder).toHaveBeenCalledWith(missingRoot);
  });

  test('skips unchanged unparsable songs on startup unless forceRetryUnparsable is true', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nora-reconcile-unparsable-'));
    tempDirs.push(root);

    const brokenSong = path.join(root, 'broken.mp3');
    await fs.writeFile(brokenSong, 'corrupt');
    const brokenStat = await fs.stat(brokenSong);

    mockGetRootFolders.mockResolvedValue([
      { id: 1, path: root, name: path.basename(root), isRoot: true }
    ]);
    mockGetAllFolders.mockResolvedValue([
      { id: 1, path: root, name: path.basename(root), isRoot: true }
    ]);
    mockDbFrom.mockResolvedValue([]);
    mockGetUnparsableSongs.mockResolvedValue([
      {
        id: 1,
        path: brokenSong,
        errorMessage: 'MPEG audio header not found',
        fileModifiedAt: brokenStat.mtime,
        isDismissed: false,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ]);

    await reconcileLibraryFolders();
    expect(mockTryToParseSong).not.toHaveBeenCalled();

    await reconcileLibraryFolders({ forceRetryUnparsable: true });
    expect(mockTryToParseSong).toHaveBeenCalledWith(brokenSong, 1, false, false, true, undefined);
  });
});
