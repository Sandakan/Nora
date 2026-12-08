import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetUserSettings = vi.fn();
const mockSaveLyricsToLRCFile = vi.fn();
const mockUpdateCachedLyrics = vi.fn();
const mockWithFileHandle = vi.fn();
const mockDataUpdateEvent = vi.fn();
const mockSendMessageToRenderer = vi.fn();

vi.mock('../../../src/main/logger', () => ({
  default: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    verbose: vi.fn()
  }
}));

vi.mock('../../../src/main/db/queries/settings', () => ({
  getUserSettings: (...args: unknown[]) => mockGetUserSettings(...args)
}));

vi.mock('../../../src/main/core/saveLyricsToLrcFile', () => ({
  default: (...args: unknown[]) => mockSaveLyricsToLRCFile(...args)
}));

vi.mock('../../../src/main/core/getSongLyrics', () => ({
  updateCachedLyrics: (...args: unknown[]) => mockUpdateCachedLyrics(...args)
}));

vi.mock('../../../src/main/utils/withFileHandle', () => ({
  withFileHandle: (...args: unknown[]) => mockWithFileHandle(...args)
}));

vi.mock('../../../src/main/fs/resolveFilePaths', () => ({
  removeDefaultAppProtocolFromFilePath: (p: string) => p.replace(/^nora:\/\/localfiles\//, '')
}));

vi.mock('../../../src/main/main', () => ({
  dataUpdateEvent: (...args: unknown[]) => mockDataUpdateEvent(...args),
  sendMessageToRenderer: (...args: unknown[]) => mockSendMessageToRenderer(...args)
}));

import saveLyricsToSong, {
  isLyricsSavePending,
  savePendingSongLyrics
} from '../../../src/main/saveLyricsToSong';

const createLyrics = (isSynced = false): SongLyrics => ({
  title: 'Sample Song',
  source: 'IN_SONG_LYRICS',
  isOfflineLyricsAvailable: true,
  lyricsType: isSynced ? 'SYNCED' : 'UN_SYNCED',
  lyrics: {
    isSynced,
    isTranslated: false,
    isRomanized: false,
    isReset: false,
    parsedLyrics: [
      {
        originalText: 'Hello world',
        translatedTexts: [],
        start: isSynced ? 1.5 : undefined,
        isEnhancedSynced: false,
        convertedLyrics: ''
      }
    ],
    unparsedLyrics: isSynced ? '[00:01.50] Hello world' : 'Hello world',
    translatedLanguages: [],
    offset: 0
  }
});

describe('saveLyricsToSong', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockGetUserSettings.mockResolvedValue({ saveLyricsInLrcFilesForSupportedSongs: false });
    mockWithFileHandle.mockResolvedValue(undefined);
    await savePendingSongLyrics('', true);
    vi.clearAllMocks();
  });

  it('queues pending tag save for supported format (.flac) and skips LRC when unsynced and setting disabled', async () => {
    const songPath = '/music/track-flac-1.flac';
    await saveLyricsToSong(`nora://localfiles/${songPath}`, createLyrics(false));

    expect(mockSaveLyricsToLRCFile).not.toHaveBeenCalled();
    expect(isLyricsSavePending(songPath)).toBe(true);
  });

  it('saves both LRC and queues pending tag save for supported format when saveLyricsInLrcFilesForSupportedSongs is true', async () => {
    mockGetUserSettings.mockResolvedValue({ saveLyricsInLrcFilesForSupportedSongs: true });
    const songPath = '/music/track-mp3-1.mp3';

    await saveLyricsToSong(songPath, createLyrics(false));

    expect(mockSaveLyricsToLRCFile).toHaveBeenCalledTimes(1);
    expect(isLyricsSavePending(songPath)).toBe(true);
  });

  it('falls back to saving LRC only (no pending tag save) for unsupported format (.m4r)', async () => {
    const songPath = '/music/ringtone.m4r';

    await saveLyricsToSong(songPath, createLyrics(false));

    expect(mockSaveLyricsToLRCFile).toHaveBeenCalledTimes(1);
    expect(isLyricsSavePending(songPath)).toBe(false);
    expect(mockSendMessageToRenderer).toHaveBeenCalledWith({
      messageCode: 'LYRICS_SAVED_IN_LRC_FILE',
      data: { ext: 'm4r' }
    });
  });

  it('writes queued lyrics via withFileHandle when savePendingSongLyrics runs', async () => {
    const songPath = '/music/track-pending.flac';
    const fakeFile = { tag: { lyrics: '' }, save: vi.fn() };
    mockWithFileHandle.mockImplementation(
      async (_path: string, cb: (file: typeof fakeFile) => Promise<void>) => {
        await cb(fakeFile);
      }
    );

    await saveLyricsToSong(songPath, createLyrics(false));
    await savePendingSongLyrics('', true);

    expect(fakeFile.tag.lyrics).toBe('Hello world');
    expect(fakeFile.save).toHaveBeenCalledTimes(1);
    expect(isLyricsSavePending(songPath)).toBe(false);
  });
});
