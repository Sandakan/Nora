import path from 'path';

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const {
  mockWatcher,
  mockWatch,
  mockEnsureFolderHierarchy,
  mockGetFolderFromPath,
  mockGetRootFolders,
  mockTryToParseSong,
  mockReParseSong,
  mockRemoveSongsFromLibrary,
  mockRemoveMusicFolder,
  mockIsMetadataUpdatesPending,
  mockSendMessageToRenderer,
  mockDataUpdateEvent,
  mockIsSongWithPathAvailable,
  mockRemoveUnparsableSongByPath
} = vi.hoisted(() => {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  const watcher = {
    on(event: string, cb: (...args: unknown[]) => void) {
      const list = listeners.get(event) ?? [];
      list.push(cb);
      listeners.set(event, list);
      return watcher;
    },
    emit(event: string, ...args: unknown[]) {
      for (const cb of listeners.get(event) ?? []) cb(...args);
    },
    removeAllListeners() {
      listeners.clear();
    },
    close: vi.fn().mockResolvedValue(undefined)
  };
  return {
    mockWatcher: watcher,
    mockWatch: vi.fn(() => watcher),
    mockEnsureFolderHierarchy: vi.fn(),
    mockGetFolderFromPath: vi.fn(),
    mockGetRootFolders: vi.fn(),
    mockTryToParseSong: vi.fn(),
    mockReParseSong: vi.fn(),
    mockRemoveSongsFromLibrary: vi.fn(),
    mockRemoveMusicFolder: vi.fn(),
    mockIsMetadataUpdatesPending: vi.fn(),
    mockSendMessageToRenderer: vi.fn(),
    mockDataUpdateEvent: vi.fn(),
    mockIsSongWithPathAvailable: vi.fn(),
    mockRemoveUnparsableSongByPath: vi.fn()
  };
});

vi.mock('chokidar', () => ({
  default: { watch: mockWatch }
}));

vi.mock('@main/db/queries/folders', () => ({
  ensureFolderHierarchy: mockEnsureFolderHierarchy,
  getFolderFromPath: mockGetFolderFromPath,
  getRootFolders: mockGetRootFolders
}));

vi.mock('@main/db/queries/songs', () => ({
  isSongWithPathAvailable: mockIsSongWithPathAvailable
}));

vi.mock('@main/db/queries/unparsableSongs', () => ({
  removeUnparsableSongByPath: mockRemoveUnparsableSongByPath
}));

vi.mock('../../../../src/main/logger', () => ({
  default: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

vi.mock('../../../../src/main/main', () => ({
  dataUpdateEvent: mockDataUpdateEvent,
  sendMessageToRenderer: mockSendMessageToRenderer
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

vi.mock('../../../../src/main/updateSong/updateSongId3Tags', () => ({
  isMetadataUpdatesPending: mockIsMetadataUpdatesPending
}));

import {
  startWatchingRoot,
  stopAllFolderWatchers
} from '../../../../src/main/fs/folderWatcherManager';

describe('folderWatcherManager', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockWatcher.removeAllListeners();
    mockIsMetadataUpdatesPending.mockReturnValue(false);
    mockIsSongWithPathAvailable.mockResolvedValue(true);
    mockRemoveUnparsableSongByPath.mockResolvedValue(false);
    mockEnsureFolderHierarchy.mockResolvedValue({ id: 42, path: path.resolve('/Music/Artist') });
  });

  afterEach(async () => {
    await stopAllFolderWatchers();
    vi.useRealTimers();
  });

  test('routes add, change (unless pending tag write), unlink, and unlinkDir events', async () => {
    const root = path.resolve('/Music');
    const songPath = path.join(root, 'Artist', 'track.MP3');
    const subDir = path.join(root, 'Artist');

    startWatchingRoot(root);
    expect(mockWatch).toHaveBeenCalledTimes(1);

    // add
    mockWatcher.emit('add', songPath);
    await vi.advanceTimersByTimeAsync(60);
    expect(mockEnsureFolderHierarchy).toHaveBeenCalledWith(path.dirname(songPath), root);
    expect(mockTryToParseSong).toHaveBeenCalledWith(
      songPath,
      42,
      false,
      true,
      false,
      expect.any(AbortSignal),
      { retryIncompleteFile: true }
    );

    // change suppressed during Nora tag write
    mockIsMetadataUpdatesPending.mockReturnValueOnce(true);
    mockWatcher.emit('change', songPath);
    await vi.advanceTimersByTimeAsync(300);
    expect(mockReParseSong).not.toHaveBeenCalled();

    // change processed when external
    mockIsMetadataUpdatesPending.mockReturnValue(false);
    mockWatcher.emit('change', songPath);
    await vi.advanceTimersByTimeAsync(300);
    expect(mockReParseSong).toHaveBeenCalledWith(songPath);

    // unlink
    mockWatcher.emit('unlink', songPath);
    await vi.advanceTimersByTimeAsync(300);
    expect(mockRemoveSongsFromLibrary).toHaveBeenCalledWith([songPath], expect.any(AbortSignal));
    expect(mockSendMessageToRenderer).toHaveBeenCalledWith({
      messageCode: 'SONG_DELETED',
      data: { name: 'track.MP3' }
    });

    // unlinkDir
    mockGetFolderFromPath.mockResolvedValue({ id: 42, path: subDir });
    mockWatcher.emit('unlinkDir', subDir);
    await vi.advanceTimersByTimeAsync(300);
    expect(mockRemoveMusicFolder).toHaveBeenCalledWith(subDir);
  });

  test('falls back to tryToParseSong on change when song is not yet in the DB', async () => {
    const root = path.resolve('/Music');
    const songPath = path.join(root, 'Artist', 'downloading.mp3');

    startWatchingRoot(root);
    mockIsSongWithPathAvailable.mockResolvedValueOnce(false);
    mockWatcher.emit('change', songPath);
    await vi.advanceTimersByTimeAsync(300);

    expect(mockReParseSong).not.toHaveBeenCalled();
    expect(mockTryToParseSong).toHaveBeenCalledWith(
      songPath,
      42,
      false,
      true,
      false,
      expect.any(AbortSignal),
      { retryIncompleteFile: true }
    );
  });
});
