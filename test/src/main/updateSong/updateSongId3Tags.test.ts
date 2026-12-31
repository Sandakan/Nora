import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import { File } from 'node-taglib-sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../src/main/logger', () => ({
  default: {
    info: vi.fn(),
    error: vi.fn((...args: unknown[]) => console.error('[TEST LOGGER ERROR]', ...args)),
    warn: vi.fn(),
    debug: vi.fn(),
    verbose: vi.fn()
  }
}));

vi.mock('../../../../src/main/fs/resolveFilePaths', () => ({
  removeDefaultAppProtocolFromFilePath: (p: string) => p.replace(/^nora:\/\/localfiles\//, '')
}));

vi.mock('../../../../src/main/main', () => ({
  dataUpdateEvent: vi.fn(),
  sendMessageToRenderer: vi.fn(),
  getSongsOutsideLibraryData: (...args: unknown[]) => mockGetSongsOutsideLibraryData(...args),
  updateSongsOutsideLibraryData: vi.fn(),
  getCurrentSongPath: vi.fn().mockReturnValue(undefined),
  DEFAULT_FILE_URL: 'nora://localfiles/'
}));

vi.mock('../../../../src/main/db/db', () => ({
  db: {}
}));

vi.mock('../../../../src/main/db/queries/songs', () => ({
  getSongById: vi.fn(),
  getAllSongs: vi.fn(),
  updateSongMetadata: vi.fn(),
  updateSongModifiedAtByPath: vi.fn()
}));

vi.mock('../../../../src/main/db/queries/albums', () => ({
  getAllAlbums: vi.fn(),
  addNewAlbums: vi.fn(),
  linkAlbumsToSong: vi.fn(),
  unlinkAlbumsFromSong: vi.fn()
}));

vi.mock('../../../../src/main/db/queries/artists', () => ({
  getAllArtists: vi.fn(),
  addNewArtists: vi.fn(),
  linkArtistsToSong: vi.fn(),
  unlinkArtistsFromSong: vi.fn()
}));

vi.mock('../../../../src/main/db/queries/genres', () => ({
  getAllGenres: vi.fn(),
  addNewGenres: vi.fn(),
  linkGenresToSong: vi.fn(),
  unlinkGenresFromSong: vi.fn()
}));

vi.mock('../../../../src/main/db/queries/settings', () => ({
  getUserSettings: vi.fn().mockResolvedValue({ saveLyricsInLrcFilesForSupportedSongs: false })
}));

vi.mock('../../../../src/main/core/saveLyricsToLrcFile', () => ({
  default: vi.fn()
}));

vi.mock('../../../../src/main/core/getSongLyrics', () => ({
  updateCachedLyrics: vi.fn()
}));

const mockGetSongsOutsideLibraryData = vi.fn().mockReturnValue([]);
const mockSendSongMetadata = vi.fn();

vi.mock('../../../../src/main/core/sendSongMetadata', () => ({
  default: (...args: unknown[]) => mockSendSongMetadata(...args)
}));

vi.mock('../../../../src/main/core/blacklistSongs', () => ({
  isSongBlacklisted: vi.fn().mockResolvedValue(false)
}));

vi.mock('../../../../src/main/other/artworks', () => ({
  prepareArtworkFiles: vi.fn(async () => ({
    isDefaultArtwork: false,
    artworkPath: 'nora://localfiles/art.webp',
    optimizedArtworkPath: 'nora://localfiles/art-opt.webp',
    realArtworkPath: 'art.webp',
    realOptimizedArtworkPath: 'art-opt.webp'
  })),
  persistPreparedArtworks: vi.fn(async () => [
    { id: 1, path: 'art.webp' },
    { id: 2, path: 'art-opt.webp' }
  ]),
  cleanupPreparedArtworks: vi.fn(),
  storeArtworks: vi.fn(),
  removeArtworkFromSystem: vi.fn(),
  generateLocalArtworkBuffer: vi.fn(async (p: string) => fs.readFile(p)),
  generateArtworkBuffer: vi.fn(async (p: string) => fs.readFile(p)),
  createTempArtwork: vi.fn(async () => path.join(os.tmpdir(), 'nora-temp-art.png'))
}));

vi.mock('../../../../src/main/parseSong/parseSong', () => ({
  manageAlbumsOfParsedSong: vi.fn(),
  manageArtistsOfParsedSong: vi.fn(),
  manageGenresOfParsedSong: vi.fn()
}));

import {
  isMetadataUpdatesPending,
  savePendingMetadataUpdates,
  default as updateSongId3Tags
} from '../../../../src/main/updateSong/updateSongId3Tags';

const ASSETS_DIR = path.resolve(__dirname, '../../../assets');

const SUPPORTED_FORMATS = [
  { ext: 'flac', fixture: 'sample.flac', supportsPictures: true },
  { ext: 'mp3', fixture: 'sample.mp3', supportsPictures: true },
  { ext: 'wav', fixture: 'sample.wav', supportsPictures: true },
  { ext: 'ogg', fixture: 'sample.ogg', supportsPictures: true },
  { ext: 'aac', fixture: 'sample.aac', supportsPictures: true },
  { ext: 'm4a', fixture: 'sample.m4a', supportsPictures: true },
  { ext: 'opus', fixture: 'sample.opus', supportsPictures: true }
] as const;

// Minimal valid 1x1 PNG buffer for artwork round-trip tests
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('updateSongId3Tags metadata round-trip across supported audio formats', () => {
  let tempDir: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nora-metadata-test-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it.each(SUPPORTED_FORMATS)(
    'accurately writes and re-reads metadata & lyrics for .$ext',
    async ({ ext, fixture }) => {
      const srcPath = path.join(ASSETS_DIR, fixture);
      const targetPath = path.join(tempDir, `test-output.${ext}`);
      await fs.copyFile(srcPath, targetPath);

      mockGetSongsOutsideLibraryData.mockReturnValue([
        { songId: 1, path: targetPath, title: 'Old Title', duration: 10 }
      ]);
      mockSendSongMetadata.mockResolvedValue({
        songId: 1,
        title: 'Old Title',
        path: targetPath,
        duration: 10
      });

      const updateResult = await updateSongId3Tags(
        targetPath,
        {
          songId: 1,
          title: `Nora Title ${ext}`,
          artists: [
            { artistId: 1, name: 'Artist One' },
            { artistId: 2, name: 'Artist Two' }
          ],
          albums: [{ albumId: 1, title: `Nora Album ${ext}` }],
          genres: [
            { genreId: 1, name: 'Electronic' },
            { genreId: 2, name: 'Ambient' }
          ],
          composer: 'Composer Name',
          trackNumber: 7,
          releasedYear: 2026,
          duration: 10,
          synchronizedLyrics: `Line 1 for ${ext}\nLine 2 for ${ext}`
        },
        false,
        false
      );

      expect(updateResult.success).toBe(true);
      expect(isMetadataUpdatesPending(targetPath)).toBe(true);
      await savePendingMetadataUpdates('', true);
      expect(isMetadataUpdatesPending(targetPath)).toBe(false);

      const reopened = File.createFromPath(targetPath);
      try {
        expect(reopened.tag.title).toBe(`Nora Title ${ext}`);
        expect(reopened.tag.performers).toEqual(['Artist One', 'Artist Two']);
        expect(reopened.tag.album).toBe(`Nora Album ${ext}`);
        expect(reopened.tag.genres).toEqual(['Electronic', 'Ambient']);
        expect(reopened.tag.composers).toEqual(['Composer Name']);
        expect(reopened.tag.track).toBe(7);
        expect(reopened.tag.year).toBe(2026);
        expect(reopened.tag.lyrics).toBe(`Line 1 for ${ext}\nLine 2 for ${ext}`);
      } finally {
        reopened.dispose();
      }
    }
  );

  it.each(SUPPORTED_FORMATS.filter((f) => f.supportsPictures))(
    'accurately writes and re-reads embedded artwork for .$ext',
    async ({ ext, fixture }) => {
      const srcPath = path.join(ASSETS_DIR, fixture);
      const targetPath = path.join(tempDir, `test-artwork.${ext}`);
      await fs.copyFile(srcPath, targetPath);

      const pngPath = path.join(tempDir, 'cover.png');
      const pngBytes = Buffer.from(TINY_PNG_BASE64, 'base64');
      await fs.writeFile(pngPath, pngBytes);

      mockGetSongsOutsideLibraryData.mockReturnValue([
        { songId: 2, path: targetPath, title: 'Old Title', duration: 10 }
      ]);
      mockSendSongMetadata.mockResolvedValue({
        songId: 2,
        title: 'Old Title',
        path: targetPath,
        duration: 10
      });

      const updateResult = await updateSongId3Tags(
        targetPath,
        {
          songId: 2,
          title: `Artwork Test ${ext}`,
          duration: 10,
          artworkPath: pngPath
        },
        false,
        false
      );

      expect(updateResult.success).toBe(true);
      await savePendingMetadataUpdates('', true);

      const reopened = File.createFromPath(targetPath);
      try {
        expect(reopened.tag.title).toBe(`Artwork Test ${ext}`);
        expect(reopened.tag.pictures.length).toBeGreaterThanOrEqual(1);
        expect(reopened.tag.pictures[0].mimeType).toBe('image/png');
        expect(reopened.tag.pictures[0].data.length).toBeGreaterThan(0);
      } finally {
        reopened.dispose();
      }
    }
  );
});
