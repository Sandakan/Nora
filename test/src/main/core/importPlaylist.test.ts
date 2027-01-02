import path from 'path';
import { pathToFileURL } from 'url';

import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('@main/db/queries/playlists', () => ({
  getPlaylistByName: vi.fn(),
  linkSongsWithPlaylist: vi.fn()
}));

vi.mock('@main/db/queries/songs', () => ({
  getSongsInPathList: vi.fn(),
  updateSongReactions: vi.fn()
}));

vi.mock('fs/promises', () => ({
  readFile: vi.fn(),
  stat: vi.fn()
}));

vi.mock('../../../../src/main/logger', () => ({
  default: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

vi.mock('../../../../src/main/main', () => ({
  sendMessageToRenderer: vi.fn(),
  showOpenDialog: vi.fn(),
  dataUpdateEvent: vi.fn()
}));

vi.mock('../../../../src/main/core/addNewPlaylist', () => ({
  default: vi.fn()
}));

import { readFile, stat } from 'fs/promises';

import { getPlaylistByName, linkSongsWithPlaylist } from '@main/db/queries/playlists';
import { getSongsInPathList, updateSongReactions } from '@main/db/queries/songs';

import addNewPlaylist from '../../../../src/main/core/addNewPlaylist';
import importPlaylist, {
  normalizePlaylistEntryPath,
  processPlaylistImport,
  validateAndResolvePlaylistFilePath
} from '../../../../src/main/core/importPlaylist';
import { dataUpdateEvent, sendMessageToRenderer, showOpenDialog } from '../../../../src/main/main';

const mockedReadFile = vi.mocked(readFile);
const mockedStat = vi.mocked(stat);
const mockedGetPlaylistByName = vi.mocked(getPlaylistByName);
const mockedLinkSongsWithPlaylist = vi.mocked(linkSongsWithPlaylist);
const mockedGetSongsInPathList = vi.mocked(getSongsInPathList);
const mockedUpdateSongReactions = vi.mocked(updateSongReactions);
const mockedAddNewPlaylist = vi.mocked(addNewPlaylist);
const mockedSendMessageToRenderer = vi.mocked(sendMessageToRenderer);
const mockedShowOpenDialog = vi.mocked(showOpenDialog);
const mockedDataUpdateEvent = vi.mocked(dataUpdateEvent);

const M3U_HEADER = '#EXTM3U';
const PLAYLIST_DIR = path.resolve('/music/playlists');
const PLAYLIST_FILE = path.join(PLAYLIST_DIR, 'test.m3u8');
const FAVORITES_FILE = path.join(PLAYLIST_DIR, 'favorites.m3u8');
const SONG1_PATH = path.resolve('/music/song1.mp3');
const SONG2_PATH = path.resolve('/music/song2.mp3');
const SONG1_ID = 101;
const SONG2_ID = 102;
const RELATIVE_SONG_PATH = 'subdir/song3.mp3';
const SONG3_ID = 103;

function makeM3u8(lines: string[]): string {
  return lines.join('\n');
}

describe('normalizePlaylistEntryPath', () => {
  test('skips blank lines and comment/EXTINF lines (including titles ending with .mp3)', () => {
    expect(normalizePlaylistEntryPath('', '/music/playlists')).toBeNull();
    expect(normalizePlaylistEntryPath('   ', '/music/playlists')).toBeNull();
    expect(normalizePlaylistEntryPath('#EXTM3U', '/music/playlists')).toBeNull();
    expect(
      normalizePlaylistEntryPath('#EXTINF:123,Artist - Title.mp3', '/music/playlists')
    ).toBeNull();
  });

  test('strips surrounding double and single quotes', () => {
    expect(normalizePlaylistEntryPath(`"${SONG1_PATH}"`, PLAYLIST_DIR)).toBe(SONG1_PATH);
    expect(normalizePlaylistEntryPath(`'${SONG1_PATH}'`, PLAYLIST_DIR)).toBe(SONG1_PATH);
  });

  test('converts file:// URIs including percent-encoded characters', () => {
    const trackPath = path.resolve('/music/Artist/Track.mp3');
    const spacedTrackPath = path.resolve('/music/Artist/Track Name.mp3');
    expect(normalizePlaylistEntryPath(pathToFileURL(trackPath).href, PLAYLIST_DIR)).toBe(trackPath);
    expect(normalizePlaylistEntryPath(pathToFileURL(spacedTrackPath).href, PLAYLIST_DIR)).toBe(
      spacedTrackPath
    );
  });

  test('resolves relative entries against playlistDir and normalizes absolute entries', () => {
    expect(normalizePlaylistEntryPath('../Artist/Track.mp3', PLAYLIST_DIR)).toBe(
      path.resolve(PLAYLIST_DIR, '../Artist/Track.mp3')
    );
    expect(
      normalizePlaylistEntryPath(
        path.join(path.resolve('/music'), 'sub', '..', 'song1.mp3'),
        PLAYLIST_DIR
      )
    ).toBe(SONG1_PATH);
  });

  test('decodes percent-encoded relative paths (VLC-style) and preserves literal % characters', () => {
    expect(normalizePlaylistEntryPath('VANDA%20-%20LASERBURN.mp3', PLAYLIST_DIR)).toBe(
      path.resolve(PLAYLIST_DIR, 'VANDA - LASERBURN.mp3')
    );
    expect(normalizePlaylistEntryPath('100% Pure.mp3', PLAYLIST_DIR)).toBe(
      path.resolve(PLAYLIST_DIR, '100% Pure.mp3')
    );
  });

  test('skips remote stream URLs', () => {
    expect(normalizePlaylistEntryPath('https://example.com/stream.mp3', PLAYLIST_DIR)).toBeNull();
    expect(normalizePlaylistEntryPath('http://example.com/radio.m3u8', PLAYLIST_DIR)).toBeNull();
    expect(normalizePlaylistEntryPath('rtsp://example.com/live.ogg', PLAYLIST_DIR)).toBeNull();
  });
});

describe('validateAndResolvePlaylistFilePath', () => {
  test('rejects empty, relative, and null-byte paths', () => {
    expect(validateAndResolvePlaylistFilePath('')).toEqual({ errorCode: 'INVALID_PATH' });
    expect(validateAndResolvePlaylistFilePath('relative/test.m3u8')).toEqual({
      errorCode: 'INVALID_PATH'
    });
    expect(validateAndResolvePlaylistFilePath('/music/test.m3u8\0.txt')).toEqual({
      errorCode: 'INVALID_PATH'
    });
  });

  test('rejects unsupported file extensions before filesystem access', () => {
    expect(validateAndResolvePlaylistFilePath('/music/test.txt')).toEqual({
      errorCode: 'INVALID_EXTENSION'
    });
  });

  test('accepts absolute .m3u and .m3u8 paths and normalizes them', () => {
    expect(validateAndResolvePlaylistFilePath('/music/dir/../test.m3u8')).toEqual({
      resolvedPath: path.resolve('/music/test.m3u8'),
      ext: '.m3u8'
    });
    expect(validateAndResolvePlaylistFilePath('/music/test.M3U')).toEqual({
      resolvedPath: path.resolve('/music/test.M3U'),
      ext: '.m3u'
    });
  });
});

describe('processPlaylistImport', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedReadFile.mockResolvedValue(makeM3u8([M3U_HEADER, SONG1_PATH, SONG2_PATH]));
    mockedStat.mockResolvedValue({ size: 1024, isFile: () => true } as never);
    mockedGetSongsInPathList.mockResolvedValue([
      { id: SONG1_ID, path: SONG1_PATH } as never,
      { id: SONG2_ID, path: SONG2_PATH } as never
    ]);
  });

  describe('entry normalization and path resolution', () => {
    test('resolves relative M3U paths against the playlist file directory', async () => {
      const resolvedRelativePath = path.resolve('/music/playlists', RELATIVE_SONG_PATH);
      mockedReadFile.mockResolvedValue(makeM3u8([M3U_HEADER, RELATIVE_SONG_PATH]));
      mockedGetSongsInPathList.mockImplementation(async (paths) => {
        if (paths.includes(resolvedRelativePath)) {
          return [{ id: SONG3_ID, path: resolvedRelativePath } as never];
        }
        return [];
      });
      mockedGetPlaylistByName.mockResolvedValue(null);
      mockedAddNewPlaylist.mockResolvedValue({ success: true, message: 'created' });

      await processPlaylistImport(PLAYLIST_FILE);

      expect(mockedGetSongsInPathList).toHaveBeenCalledWith(
        expect.arrayContaining([resolvedRelativePath])
      );
      expect(mockedSendMessageToRenderer).toHaveBeenCalledTimes(1);
    });

    test('imports file:// URIs, percent-encoded paths, quoted paths, and skips #EXTINF lines', async () => {
      const spacedPath = path.resolve('/music/My Artist/My Track.mp3');
      mockedReadFile.mockResolvedValue(
        makeM3u8([
          '\uFEFF#EXTM3U',
          '#EXTINF:210,Artist - Fake.mp3',
          pathToFileURL(spacedPath).href,
          `"${SONG1_PATH}"`,
          `'${SONG2_PATH}'`
        ])
      );
      mockedGetSongsInPathList.mockResolvedValue([
        { id: SONG3_ID, path: spacedPath } as never,
        { id: SONG1_ID, path: SONG1_PATH } as never,
        { id: SONG2_ID, path: SONG2_PATH } as never
      ]);
      mockedGetPlaylistByName.mockResolvedValue(null);
      mockedAddNewPlaylist.mockResolvedValue({ success: true, message: 'created' });

      await processPlaylistImport(PLAYLIST_FILE);

      expect(mockedGetSongsInPathList).toHaveBeenCalledWith([spacedPath, SONG1_PATH, SONG2_PATH]);
      expect(mockedAddNewPlaylist).toHaveBeenCalledWith('test', ['103', '101', '102']);
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_SUCCESS',
        data: { name: 'test' }
      });
    });

    test('supports headerless .m3u playlists', async () => {
      mockedReadFile.mockResolvedValue(makeM3u8([SONG1_PATH, SONG2_PATH]));
      mockedGetPlaylistByName.mockResolvedValue(null);
      mockedAddNewPlaylist.mockResolvedValue({ success: true, message: 'created' });

      await processPlaylistImport('/music/playlists/plain.m3u');

      expect(mockedAddNewPlaylist).toHaveBeenCalledWith('plain', ['101', '102']);
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_SUCCESS',
        data: { name: 'plain' }
      });
    });

    test('imports VLC-style CRLF M3U8 with #EXTVLCOPT and relative percent-encoded filenames', async () => {
      const track1 = path.resolve(PLAYLIST_DIR, 'VANDA - LASERBURN.mp3');
      const track2 = path.resolve(PLAYLIST_DIR, 'Viperactive - Set Me Free.mp3');
      mockedReadFile.mockResolvedValue(
        [
          '#EXTM3U',
          '#EXTINF:216,VANDA - LASERBURN',
          '#EXTVLCOPT:file-caching=1000',
          'VANDA%20-%20LASERBURN.mp3',
          '#EXTINF:211,Viperactive - Viperactive - Set Me Free',
          '#EXTVLCOPT:file-caching=1000',
          'Viperactive%20-%20Set%20Me%20Free.mp3'
        ].join('\r\n')
      );
      mockedGetSongsInPathList.mockResolvedValue([
        { id: SONG1_ID, path: track1 } as never,
        { id: SONG2_ID, path: track2 } as never
      ]);
      mockedGetPlaylistByName.mockResolvedValue(null);
      mockedAddNewPlaylist.mockResolvedValue({ success: true, message: 'created' });

      await processPlaylistImport(path.join(PLAYLIST_DIR, 'testplaylist.m3u8'));

      expect(mockedGetSongsInPathList).toHaveBeenCalledWith([track1, track2]);
      expect(mockedAddNewPlaylist).toHaveBeenCalledWith('testplaylist', ['101', '102']);
      expect(mockedSendMessageToRenderer).toHaveBeenCalledTimes(1);
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_SUCCESS',
        data: { name: 'testplaylist' }
      });
    });

    test('supports uppercase audio extensions', async () => {
      const upperSongPath = path.resolve(PLAYLIST_DIR, 'TRACK.FLAC');
      mockedReadFile.mockResolvedValue(makeM3u8([M3U_HEADER, 'TRACK.FLAC']));
      mockedGetSongsInPathList.mockResolvedValue([{ id: SONG3_ID, path: upperSongPath } as never]);
      mockedGetPlaylistByName.mockResolvedValue(null);
      mockedAddNewPlaylist.mockResolvedValue({ success: true, message: 'created' });

      await processPlaylistImport(PLAYLIST_FILE);

      expect(mockedGetSongsInPathList).toHaveBeenCalledWith([upperSongPath]);
      expect(mockedAddNewPlaylist).toHaveBeenCalledWith('test', ['103']);
    });

    test('skips raw text lines that are neither valid paths nor audio files', async () => {
      mockedReadFile.mockResolvedValue(
        makeM3u8([M3U_HEADER, '', '# comment line', '  ', 'not-a-path'])
      );

      await processPlaylistImport(PLAYLIST_FILE);

      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_FAILED_DUE_TO_INVALID_FILE_DATA'
      });
    });

    test('rejects remote-only HLS stream M3U8 playlists as INVALID_FILE_DATA', async () => {
      mockedReadFile.mockResolvedValue(
        makeM3u8([M3U_HEADER, '#EXTINF:-1,Live Stream', 'https://example.com/stream.mp3'])
      );

      await processPlaylistImport(PLAYLIST_FILE);

      expect(mockedGetSongsInPathList).not.toHaveBeenCalled();
      expect(mockedSendMessageToRenderer).toHaveBeenCalledTimes(1);
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_FAILED_DUE_TO_INVALID_FILE_DATA'
      });
    });
  });

  describe('single-notification and error handling', () => {
    test('unavailable > 0, available > 0 — sends EXACTLY ONE success message', async () => {
      mockedGetSongsInPathList.mockResolvedValue([{ id: SONG1_ID, path: SONG1_PATH } as never]);
      mockedGetPlaylistByName.mockResolvedValue(null);
      mockedAddNewPlaylist.mockResolvedValue({ success: true, message: 'created' });

      await processPlaylistImport(PLAYLIST_FILE);

      expect(mockedSendMessageToRenderer).toHaveBeenCalledTimes(1);
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_SUCCESS',
        data: { name: 'test' }
      });
    });

    test('unavailable > 0, available = 0 — sends SONGS_OUTSIDE_LIBRARY with count', async () => {
      mockedGetSongsInPathList.mockResolvedValue([]);

      await processPlaylistImport(PLAYLIST_FILE);

      expect(mockedSendMessageToRenderer).toHaveBeenCalledTimes(1);
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_FAILED_DUE_TO_SONGS_OUTSIDE_LIBRARY',
        data: { count: 2 }
      });
    });

    test('empty M3U8 with only #EXTM3U creates an empty playlist', async () => {
      mockedReadFile.mockResolvedValue(makeM3u8([M3U_HEADER]));
      mockedGetPlaylistByName.mockResolvedValue(null);
      mockedAddNewPlaylist.mockResolvedValue({ success: true, message: 'created' });

      await processPlaylistImport(PLAYLIST_FILE);

      expect(mockedGetSongsInPathList).not.toHaveBeenCalled();
      expect(mockedAddNewPlaylist).toHaveBeenCalledWith('test', []);
      expect(mockedSendMessageToRenderer).toHaveBeenCalledTimes(1);
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_SUCCESS',
        data: { name: 'test' }
      });
    });

    test('completely empty M3U8 file creates an empty playlist', async () => {
      mockedReadFile.mockResolvedValue('   \r\n  ');
      mockedGetPlaylistByName.mockResolvedValue(null);
      mockedAddNewPlaylist.mockResolvedValue({ success: true, message: 'created' });

      await processPlaylistImport(PLAYLIST_FILE);

      expect(mockedAddNewPlaylist).toHaveBeenCalledWith('test', []);
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_SUCCESS',
        data: { name: 'test' }
      });
    });

    test('empty M3U8 for existing playlist skips linking and reports count 0', async () => {
      mockedReadFile.mockResolvedValue(makeM3u8([M3U_HEADER]));
      mockedGetPlaylistByName.mockResolvedValue({ id: 7, name: 'test' } as never);

      await processPlaylistImport(PLAYLIST_FILE);

      expect(mockedLinkSongsWithPlaylist).not.toHaveBeenCalled();
      expect(mockedDataUpdateEvent).not.toHaveBeenCalled();
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_TO_EXISTING_PLAYLIST',
        data: { count: 0, name: 'test' }
      });
    });

    test('empty M3U8 for Favorites skips reaction updates and reports count 0', async () => {
      mockedReadFile.mockResolvedValue(makeM3u8([M3U_HEADER]));

      await processPlaylistImport(FAVORITES_FILE);

      expect(mockedUpdateSongReactions).not.toHaveBeenCalled();
      expect(mockedDataUpdateEvent).not.toHaveBeenCalled();
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_SUCCESS',
        data: { name: 'Favorites', count: 0 }
      });
    });

    test('non-M3U/M3U8 extension rejects without calling stat or readFile', async () => {
      await processPlaylistImport('/music/import/test.txt');

      expect(mockedStat).not.toHaveBeenCalled();
      expect(mockedReadFile).not.toHaveBeenCalled();
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_FAILED_DUE_TO_INVALID_FILE_EXTENSION'
      });
    });

    test('relative or null-byte filePath rejects without calling stat or readFile', async () => {
      await processPlaylistImport('relative/test.m3u8');
      await processPlaylistImport('/music/test.m3u8\0.txt');

      expect(mockedStat).not.toHaveBeenCalled();
      expect(mockedReadFile).not.toHaveBeenCalled();
      expect(mockedSendMessageToRenderer).toHaveBeenCalledTimes(2);
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_FAILED'
      });
    });

    test('rejects non-file stat result before reading', async () => {
      mockedStat.mockResolvedValue({ size: 1024, isFile: () => false } as never);

      await processPlaylistImport(PLAYLIST_FILE);

      expect(mockedReadFile).not.toHaveBeenCalled();
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_FAILED'
      });
    });

    test('rejects oversized playlist file before reading it', async () => {
      mockedStat.mockResolvedValue({ size: 100 * 1024 * 1024, isFile: () => true } as never);

      await processPlaylistImport('/music/import/huge.m3u8');

      expect(mockedReadFile).not.toHaveBeenCalled();
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_FAILED'
      });
    });

    test('supports headerless .m3u8 playlists', async () => {
      const resolvedSongPath = path.resolve(PLAYLIST_DIR, 'song1.mp3');
      mockedReadFile.mockResolvedValue('# My playlist\nsong1.mp3');
      mockedGetSongsInPathList.mockResolvedValue([
        { id: SONG1_ID, path: resolvedSongPath } as never
      ]);
      mockedGetPlaylistByName.mockResolvedValue(null);
      mockedAddNewPlaylist.mockResolvedValue({ success: true, message: 'created' });

      await processPlaylistImport(PLAYLIST_FILE);

      expect(mockedAddNewPlaylist).toHaveBeenCalledWith('test', ['101']);
      expect(mockedSendMessageToRenderer).toHaveBeenCalledTimes(1);
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_SUCCESS',
        data: { name: 'test' }
      });
    });
  });

  describe('dataUpdateEvent notifications', () => {
    test('Favorites import calls updateSongReactions and dataUpdateEvent', async () => {
      mockedUpdateSongReactions.mockResolvedValue(undefined as never);

      await processPlaylistImport(FAVORITES_FILE);

      expect(mockedUpdateSongReactions).toHaveBeenCalledWith([SONG1_ID, SONG2_ID], 'liked');
      expect(mockedDataUpdateEvent).toHaveBeenCalledWith('songs/likes', [SONG1_ID, SONG2_ID]);
    });

    test('Existing-playlist import calls dataUpdateEvent after linkSongsWithPlaylist', async () => {
      mockedGetPlaylistByName.mockResolvedValue({ id: 7, name: 'test' } as never);
      mockedLinkSongsWithPlaylist.mockResolvedValue(undefined as never);

      await processPlaylistImport(PLAYLIST_FILE);

      expect(mockedLinkSongsWithPlaylist).toHaveBeenCalledWith([SONG1_ID, SONG2_ID], 7);
      expect(mockedDataUpdateEvent).toHaveBeenCalledWith('playlists/newSong', [SONG1_ID, SONG2_ID]);
    });

    test('New-playlist import does not double-fire dataUpdateEvent', async () => {
      mockedGetPlaylistByName.mockResolvedValue(null);
      mockedAddNewPlaylist.mockResolvedValue({ success: true, message: 'created' });

      await processPlaylistImport(PLAYLIST_FILE);

      expect(mockedDataUpdateEvent).not.toHaveBeenCalled();
    });

    test('Failed favorites import does not call dataUpdateEvent', async () => {
      mockedUpdateSongReactions.mockRejectedValue(new Error('db down'));

      await processPlaylistImport(FAVORITES_FILE);

      expect(mockedDataUpdateEvent).not.toHaveBeenCalled();
      expect(mockedSendMessageToRenderer).toHaveBeenCalledWith({
        messageCode: 'PLAYLIST_IMPORT_FAILED'
      });
    });
  });
});

describe('importPlaylist dialog multi-selection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedStat.mockResolvedValue({ size: 1024, isFile: () => true } as never);
    mockedReadFile.mockResolvedValue(makeM3u8([M3U_HEADER, SONG1_PATH]));
    mockedGetSongsInPathList.mockResolvedValue([{ id: SONG1_ID, path: SONG1_PATH } as never]);
    mockedGetPlaylistByName.mockResolvedValue(null);
    mockedAddNewPlaylist.mockResolvedValue({ success: true, message: 'created' });
  });

  test('imports multiple selected playlists sequentially', async () => {
    mockedShowOpenDialog.mockResolvedValue([
      '/music/playlists/one.m3u8',
      '/music/playlists/two.m3u'
    ]);

    await importPlaylist();

    expect(mockedShowOpenDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: ['openFile', 'multiSelections']
      })
    );
    expect(mockedAddNewPlaylist).toHaveBeenNthCalledWith(1, 'one', ['101']);
    expect(mockedAddNewPlaylist).toHaveBeenNthCalledWith(2, 'two', ['101']);
  });
});
