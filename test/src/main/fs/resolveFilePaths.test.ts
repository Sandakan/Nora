import { describe, expect, test, vi } from 'vitest';

vi.mock('@db/schema', () => ({
  artworks: {
    $inferSelect: {}
  }
}));

vi.mock('../../../../src/main/filesystem', () => ({
  DEFAULT_ARTWORK_SAVE_LOCATION: 'artworks',
  DEFAULT_FILE_URL: 'nora://localfiles/'
}));

vi.mock('../../../../src/renderer/src/assets/images/webp/album_cover_default.webp?asset', () => ({
  default: 'album-cover.webp'
}));
vi.mock('../../../../src/renderer/src/assets/images/webp/artist_cover_default.webp?asset', () => ({
  default: 'artist-cover.webp'
}));
vi.mock(
  '../../../../src/renderer/src/assets/images/webp/favorites-playlist-icon.webp?asset',
  () => ({
    default: 'favorites-playlist.webp'
  })
);
vi.mock('../../../../src/renderer/src/assets/images/webp/history-playlist-icon.webp?asset', () => ({
  default: 'history-playlist.webp'
}));
vi.mock(
  '../../../../src/renderer/src/assets/images/webp/playlist_cover_default.webp?asset',
  () => ({
    default: 'playlist-cover.webp'
  })
);
vi.mock('../../../../src/renderer/src/assets/images/webp/song_cover_default.webp?asset', () => ({
  default: 'song-cover.webp'
}));

import {
  addDefaultAppProtocolToFilePath,
  getPlaylistArtworkPath,
  getSongArtworkPath,
  isDefaultArtworkPath,
  parseAlbumArtworks,
  parseArtistArtworks,
  parseArtistOnlineArtworks,
  parseGenreArtworks,
  parsePlaylistArtworks,
  parseSongArtworks,
  removeDefaultAppProtocolFromFilePath,
  resetArtworkCache,
  resolveSongFilePath
} from '../../../../src/main/fs/resolveFilePaths';

describe('resolveFilePaths', () => {
  test('resolveSongFilePath adds cache-busting timestamp by default', () => {
    const resolved = resolveSongFilePath('C:/Music/Test.flac');

    expect(resolved).toContain('C:/Music/Test.flac');
    expect(resolved).toContain('?ts=');
  });

  test('resolveSongFilePath returns raw path when sendRealPath=true', () => {
    const resolved = resolveSongFilePath('C:/Music/Test.flac', false, true);

    expect(resolved).toBe('C:/Music/Test.flac');
  });

  test('resetArtworkCache returns numeric timestamp for single key and all', () => {
    const songTs = resetArtworkCache('songs');
    const allTs = resetArtworkCache('all');

    expect(typeof songTs).toBe('number');
    expect(typeof allTs).toBe('number');
    expect(allTs).toBeGreaterThanOrEqual(songTs);
  });

  test('getSongArtworkPath returns generated artwork paths when available', () => {
    const paths = getSongArtworkPath(42, true, true);

    expect(paths.isDefaultArtwork).toBe(false);
    expect(paths.artworkPath).toContain('42.webp');
    expect(paths.optimizedArtworkPath).toContain('42-optimized.webp');
    expect(paths.artworkPath).toContain('?ts=');
  });

  test('getSongArtworkPath returns default artwork when unavailable', () => {
    const paths = getSongArtworkPath(42, false, true);

    expect(paths.isDefaultArtwork).toBe(true);
    expect(paths.artworkPath).toContain('song-cover.webp');
    expect(paths.optimizedArtworkPath).toContain('song-cover.webp');
  });

  test('parseSongArtworks picks high and low resolution images when both exist', () => {
    const paths = parseSongArtworks(
      [
        { width: 1000, height: 1000, path: 'high.webp' },
        { width: 300, height: 300, path: 'low.webp' }
      ] as never,
      true,
      false
    );

    expect(paths.isDefaultArtwork).toBe(false);
    expect(paths.artworkPath).toContain('high.webp');
    expect(paths.optimizedArtworkPath).toContain('low.webp');
    expect(paths.artworkPath).toContain('?ts=');
  });

  test('parseSongArtworks falls back to default artwork when no suitable pair exists', () => {
    const paths = parseSongArtworks([{ width: 300, height: 300, path: 'low.webp' }] as never);

    expect(paths.isDefaultArtwork).toBe(true);
    expect(paths.artworkPath).toContain('song-cover.webp');
    expect(paths.optimizedArtworkPath).toContain('song-cover.webp');
  });

  test('parseSongArtworks marks stored default artwork rows as isDefaultArtwork=true', () => {
    const paths = parseSongArtworks(
      [
        { width: 1000, height: 1000, path: 'song-cover.webp' },
        { width: 50, height: 50, path: 'song-cover.webp' }
      ] as never,
      true,
      false
    );

    expect(paths.isDefaultArtwork).toBe(true);
    expect(isDefaultArtworkPath('nora://localfiles/song-cover.webp?ts=123')).toBe(true);
    expect(isDefaultArtworkPath('nora://localfiles/C:/covers/custom.webp?ts=123')).toBe(false);
  });

  test('parseAlbumArtworks, parseArtistArtworks, parseGenreArtworks, and parsePlaylistArtworks detect default assets', () => {
    expect(
      parseAlbumArtworks([{ width: 1000, height: 1000, path: 'album-cover.webp' }] as never)
        .isDefaultArtwork
    ).toBe(true);
    expect(
      parseArtistArtworks([{ width: 1000, height: 1000, path: 'artist-cover.webp' }] as never)
        .isDefaultArtwork
    ).toBe(true);
    expect(
      parseGenreArtworks([{ width: 1000, height: 1000, path: 'song-cover.webp' }] as never)
        .isDefaultArtwork
    ).toBe(true);
    expect(
      parsePlaylistArtworks([{ width: 1000, height: 1000, path: 'playlist-cover.webp' }] as never)
        .isDefaultArtwork
    ).toBe(true);
  });

  test('getPlaylistArtworkPath returns history and favorites defaults', () => {
    const history = getPlaylistArtworkPath('History', false, true);
    const favorites = getPlaylistArtworkPath('Favorites', false, true);

    expect(history.artworkPath).toContain('history-playlist.webp');
    expect(favorites.artworkPath).toContain('favorites-playlist.webp');
  });

  test('removeDefaultAppProtocolFromFilePath strips protocol and query string', () => {
    const input = 'nora://localfiles/C:/Music/Song.flac?ts=1234';
    const output = removeDefaultAppProtocolFromFilePath(input);

    expect(output).toContain('C:/Music/Song.flac');
    expect(output).not.toContain('?ts=');
  });

  test('removeDefaultAppProtocolFromFilePath returns windows-style path without leading slash', () => {
    const output = removeDefaultAppProtocolFromFilePath(
      'nora://localfiles/C:/Music/Song.flac?ts=1234',
      'win32'
    );

    expect(output).toBe('C:/Music/Song.flac');
  });

  test('removeDefaultAppProtocolFromFilePath returns leading slash on linux paths', () => {
    const output = removeDefaultAppProtocolFromFilePath(
      'nora://localfiles/home/ada/music/song.flac?ts=1234',
      'linux'
    );

    expect(output).toBe('/home/ada/music/song.flac');
  });

  test('removeDefaultAppProtocolFromFilePath returns leading slash on macos paths', () => {
    const output = removeDefaultAppProtocolFromFilePath(
      'nora://localfiles/Users/ada/Music/song.flac?ts=1234',
      'darwin'
    );

    expect(output).toBe('/Users/ada/Music/song.flac');
  });

  test('removeDefaultAppProtocolFromFilePath handles complex and multi-param query strings', () => {
    const input = 'nora://localfiles/C:/Music/Song.flac?ts=1234&key=val&special=hello%20world';
    const output = removeDefaultAppProtocolFromFilePath(input, 'win32');

    expect(output).toBe('C:/Music/Song.flac');
  });

  test('removeDefaultAppProtocolFromFilePath is immune to ReDoS on repeated question mark inputs', () => {
    const maliciousQuery = `nora://localfiles/C:/Music/Song.flac?${'?'.repeat(10000)}`;
    const startTime = performance.now();
    const output = removeDefaultAppProtocolFromFilePath(maliciousQuery, 'win32');
    const elapsed = performance.now() - startTime;

    expect(output).toBe('C:/Music/Song.flac');
    expect(elapsed).toBeLessThan(50); // Should execute in sub-millisecond time
  });

  test('removeDefaultAppProtocolFromFilePath handles strings starting with question marks safely', () => {
    const maliciousString = `?${'?'.repeat(10000)}`;
    const startTime = performance.now();
    const output = removeDefaultAppProtocolFromFilePath(maliciousString, 'win32');
    const elapsed = performance.now() - startTime;

    expect(output).toBe('');
    expect(elapsed).toBeLessThan(50);
  });

  test('removeDefaultAppProtocolFromFilePath handles windows backslash protocols', () => {
    const input = 'nora:\\localfiles\\C:\\Music\\Song.flac?ts=1234';
    const output = removeDefaultAppProtocolFromFilePath(input, 'win32');

    expect(output).toBe('C:\\Music\\Song.flac');
  });

  test('removeDefaultAppProtocolFromFilePath handles plain paths without query strings', () => {
    const input = 'nora://localfiles/C:/Music/Song.flac';
    const output = removeDefaultAppProtocolFromFilePath(input, 'win32');

    expect(output).toBe('C:/Music/Song.flac');
  });

  test('parseArtistOnlineArtworks maps saved Deezer dimensions (56, 250, 1000) accurately', () => {
    const result = parseArtistOnlineArtworks([
      { source: 'REMOTE', width: 56, height: 56, path: 'https://example.com/56.jpg' },
      { source: 'REMOTE', width: 250, height: 250, path: 'https://example.com/250.jpg' },
      { source: 'REMOTE', width: 1000, height: 1000, path: 'https://example.com/1000.jpg' }
    ] as never);

    expect(result).toEqual({
      picture_small: 'https://example.com/56.jpg',
      picture_medium: 'https://example.com/250.jpg',
      picture_xl: 'https://example.com/1000.jpg'
    });
  });

  test('parseArtistOnlineArtworks returns fallback paths when picture_xl is absent', () => {
    const result = parseArtistOnlineArtworks([
      { source: 'REMOTE', width: 56, height: 56, path: 'https://example.com/56.jpg' },
      { source: 'REMOTE', width: 250, height: 250, path: 'https://example.com/250.jpg' }
    ] as never);

    expect(result).toEqual({
      picture_small: 'https://example.com/56.jpg',
      picture_medium: 'https://example.com/250.jpg',
      picture_xl: undefined
    });
  });

  test('addDefaultAppProtocolToFilePath prefixes nora localfiles path', () => {
    const output = addDefaultAppProtocolToFilePath('C:/Music/Song.flac');

    expect(output).toContain('localfiles');
    expect(output).toContain('C:/Music/Song.flac');
    expect(output.startsWith('nora:')).toBe(true);
  });

  test('round-trips special characters (%, literal %20, #, ?, spaces, Unicode) on win32 and posix', () => {
    const winPath = 'C:/Music/100% Mix/Track #1? [literal %20] 日本語.mp3';
    const winUrl = addDefaultAppProtocolToFilePath(winPath);
    expect(winUrl).toBe(
      'nora://localfiles/C:/Music/100%25%20Mix/Track%20%231%3F%20%5Bliteral%20%2520%5D%20%E6%97%A5%E6%9C%AC%E8%AA%9E.mp3'
    );
    expect(removeDefaultAppProtocolFromFilePath(winUrl, 'win32')).toBe(winPath);

    const resolvedWinUrl = resolveSongFilePath(winPath, false, false);
    expect(removeDefaultAppProtocolFromFilePath(resolvedWinUrl, 'win32')).toBe(winPath);

    const posixPath = '/home/ada/Music/100% Mix/Track #1? [literal %20] 日本語.flac';
    const posixUrl = addDefaultAppProtocolToFilePath(posixPath);
    expect(removeDefaultAppProtocolFromFilePath(posixUrl, 'linux')).toBe(posixPath);
    expect(removeDefaultAppProtocolFromFilePath(posixUrl, 'darwin')).toBe(posixPath);
  });

  test('removeDefaultAppProtocolFromFilePath is idempotent and does not double-decode or double-slash', () => {
    const winUrl = 'nora://localfiles/C:/Music/literal%20%2520%20name%3F.mp3?ts=1';
    const onceWin = removeDefaultAppProtocolFromFilePath(winUrl, 'win32');
    expect(onceWin).toBe('C:/Music/literal %20 name?.mp3');
    expect(removeDefaultAppProtocolFromFilePath(onceWin, 'win32')).toBe(onceWin);

    const posixUrl = 'nora://localfiles/home/ada/literal%20%2520%20name%3F.mp3?ts=1';
    const oncePosix = removeDefaultAppProtocolFromFilePath(posixUrl, 'linux');
    expect(oncePosix).toBe('/home/ada/literal %20 name?.mp3');
    expect(removeDefaultAppProtocolFromFilePath(oncePosix, 'linux')).toBe(oncePosix);
    expect(removeDefaultAppProtocolFromFilePath(oncePosix, 'darwin')).toBe(oncePosix);
  });

  test('removeDefaultAppProtocolFromFilePath handles malformed unencoded % safely', () => {
    expect(
      removeDefaultAppProtocolFromFilePath('nora://localfiles/C:/Music/100% song.mp3', 'win32')
    ).toBe('C:/Music/100% song.mp3');
    expect(
      removeDefaultAppProtocolFromFilePath('nora://localfiles/home/ada/100% song.mp3', 'linux')
    ).toBe('/home/ada/100% song.mp3');
  });

  test('addDefaultAppProtocolToFilePath does not double-prefix or double-encode nora URLs', () => {
    const encoded = 'nora://localfiles/C:/Music/100%25%20Track%20%231.mp3?ts=123';
    expect(addDefaultAppProtocolToFilePath(encoded)).toBe(
      'nora://localfiles/C:/Music/100%25%20Track%20%231.mp3'
    );
  });
});
