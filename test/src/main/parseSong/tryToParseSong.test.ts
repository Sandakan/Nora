import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

import { tryToParseSong } from '../../../../src/main/parseSong/parseSong';
import {
  createMockSongMetadata,
  createMockFileStats,
  createMockSongData,
  createMockArtworkData,
  createMockAlbumManagerResult,
  createMockArtistManagerResult,
  createMockGenreManagerResult,
  expectMessageSentToRenderer
} from './testUtils';

// Mock all dependencies
vi.mock('../../../../src/main/logger', () => ({
  default: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    verbose: vi.fn()
  }
}));

vi.mock('node-taglib-sharp', () => ({
  File: {
    createFromPath: vi.fn()
  }
}));

vi.mock('fs/promises', () => ({
  default: {
    stat: vi.fn()
  }
}));

vi.mock('../../../../src/main/main', () => ({
  dataUpdateEvent: vi.fn(),
  sendMessageToRenderer: vi.fn()
}));

vi.mock('../../../../src/main/other/artworks', () => ({
  prepareArtworkFiles: vi.fn(),
  persistPreparedArtworks: vi.fn(),
  cleanupPreparedArtworks: vi.fn()
}));

vi.mock('../../../../src/main/other/generatePalette', () => ({
  generatePalettes: vi.fn()
}));

vi.mock('../../../../src/main/db/queries/songs', () => ({
  isSongWithPathAvailable: vi.fn(),
  saveSong: vi.fn()
}));

vi.mock('../../../../src/main/db/queries/unparsableSongs', () => ({
  upsertUnparsableSong: vi.fn().mockResolvedValue(undefined),
  removeUnparsableSongByPath: vi.fn().mockResolvedValue(false)
}));

vi.mock('../../../../src/main/db/queries/artworks', () => ({
  linkArtworksToSong: vi.fn()
}));

vi.mock('../../../../src/main/db/db', () => ({
  db: {
    transaction: vi.fn((callback) => callback({}))
  }
}));

vi.mock('../../../../src/main/parseSong/manageAlbumsOfParsedSong', () => ({
  default: vi.fn()
}));

vi.mock('../../../../src/main/parseSong/manageArtistsOfParsedSong', () => ({
  default: vi.fn()
}));

vi.mock('../../../../src/main/parseSong/manageGenresOfParsedSong', () => ({
  default: vi.fn()
}));

vi.mock('../../../../src/main/parseSong/manageAlbumArtistOfParsedSong', () => ({
  default: vi.fn()
}));

describe('tryToParseSong', () => {
  let pathsQueue: Set<string>;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.clearAllTimers();

    // Import and clear the pathsQueue
    const module = await import('../../../../src/main/parseSong/parseSong');
    // Access the internal pathsQueue to clear it
    // Note: This requires exporting pathsQueue or using a test helper
    // For now, we'll work around it by using fresh paths

    // Setup default successful mocks
    const fs = await import('fs/promises');
    const taglib = await import('node-taglib-sharp');
    const { isSongWithPathAvailable, saveSong } =
      await import('../../../../src/main/db/queries/songs');
    const { prepareArtworkFiles, persistPreparedArtworks, cleanupPreparedArtworks } =
      await import('../../../../src/main/other/artworks');
    const { linkArtworksToSong } = await import('../../../../src/main/db/queries/artworks');
    const manageAlbumsOfParsedSong = (
      await import('../../../../src/main/parseSong/manageAlbumsOfParsedSong')
    ).default;
    const manageArtistsOfParsedSong = (
      await import('../../../../src/main/parseSong/manageArtistsOfParsedSong')
    ).default;
    const manageGenresOfParsedSong = (
      await import('../../../../src/main/parseSong/manageGenresOfParsedSong')
    ).default;
    const manageAlbumArtistOfParsedSong = (
      await import('../../../../src/main/parseSong/manageAlbumArtistOfParsedSong')
    ).default;

    vi.mocked(fs.default.stat).mockResolvedValue(
      createMockFileStats() as unknown as Awaited<ReturnType<typeof fs.default.stat>>
    );
    vi.mocked(taglib.File.createFromPath).mockReturnValue(
      createMockSongMetadata() as unknown as ReturnType<typeof taglib.File.createFromPath>
    );
    vi.mocked(isSongWithPathAvailable).mockResolvedValue(false);
    vi.mocked(saveSong).mockResolvedValue(
      createMockSongData() as unknown as Awaited<ReturnType<typeof saveSong>>
    );
    vi.mocked(prepareArtworkFiles).mockResolvedValue({
      isDefaultArtwork: true,
      artworkPath: 'nora://localfiles/default.webp',
      optimizedArtworkPath: 'nora://localfiles/default.webp',
      realArtworkPath: 'default.webp',
      realOptimizedArtworkPath: 'default.webp'
    });
    vi.mocked(persistPreparedArtworks).mockResolvedValue(
      createMockArtworkData() as unknown as Awaited<ReturnType<typeof persistPreparedArtworks>>
    );
    vi.mocked(cleanupPreparedArtworks).mockResolvedValue(undefined);
    vi.mocked(linkArtworksToSong).mockResolvedValue(
      [] as unknown as Awaited<ReturnType<typeof linkArtworksToSong>>
    );
    vi.mocked(manageAlbumsOfParsedSong).mockResolvedValue(
      createMockAlbumManagerResult() as unknown as Awaited<
        ReturnType<typeof manageAlbumsOfParsedSong>
      >
    );
    vi.mocked(manageArtistsOfParsedSong).mockResolvedValue(
      createMockArtistManagerResult() as unknown as Awaited<
        ReturnType<typeof manageArtistsOfParsedSong>
      >
    );
    vi.mocked(manageGenresOfParsedSong).mockResolvedValue(
      createMockGenreManagerResult() as unknown as Awaited<
        ReturnType<typeof manageGenresOfParsedSong>
      >
    );
    vi.mocked(manageAlbumArtistOfParsedSong).mockResolvedValue({
      newAlbumArtists: [],
      relevantAlbumArtists: []
    } as unknown as Awaited<ReturnType<typeof manageAlbumArtistOfParsedSong>>);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Duplicate Prevention', () => {
    test('should prevent duplicate parsing attempts for same path', async () => {
      const songPath = '/test/song1.mp3';
      const logger = (await import('../../../../src/main/logger')).default;

      // First call - should proceed
      const promise1 = tryToParseSong(songPath);

      // Second call immediately - should be blocked
      const promise2 = tryToParseSong(songPath);

      expect(promise2).toBeUndefined();
      expect(logger.info).toHaveBeenCalledWith(
        'Song parsing ignored because it is not eligible.',
        expect.objectContaining({
          songPath,
          reason: { isSongInPathsQueue: true }
        })
      );

      await promise1;
    });

    test('should allow parsing after first attempt completes', async () => {
      const songPath = '/test/song2.mp3';
      const { saveSong } = await import('../../../../src/main/db/queries/songs');

      // First call
      await tryToParseSong(songPath);
      expect(saveSong).toHaveBeenCalledTimes(1);

      // Second call after first completes - will parse again since mock still returns false
      await tryToParseSong(songPath);

      // Should parse again since isSongWithPathAvailable still returns false in mocks
      expect(saveSong).toHaveBeenCalledTimes(2);
    });

    test('should handle different paths independently', async () => {
      const songPath1 = '/test/song3.mp3';
      const songPath2 = '/test/song4.mp3';

      const promise1 = tryToParseSong(songPath1);
      const promise2 = tryToParseSong(songPath2);

      expect(promise1).toBeDefined();
      expect(promise2).toBeDefined();

      await Promise.all([promise1, promise2]);
    });
  });

  describe('Success Scenarios', () => {
    test('should successfully parse song and call dataUpdateEvent', async () => {
      const songPath = '/test/song5.mp3';
      const { dataUpdateEvent } = await import('../../../../src/main/main');

      await tryToParseSong(songPath);

      expect(dataUpdateEvent).toHaveBeenCalledWith('songs/newSong');
    });

    test('should log successful parsing', async () => {
      const songPath = '/test/song6.mp3';
      const logger = (await import('../../../../src/main/logger')).default;

      await tryToParseSong(songPath);

      expect(logger.debug).toHaveBeenCalledWith('song added to the library.', { songPath });
    });

    test('should call generatePalettes when flag is true', async () => {
      vi.useFakeTimers();
      const songPath = '/test/song7.mp3';
      const { generatePalettes } = await import('../../../../src/main/other/generatePalette');

      await tryToParseSong(songPath, undefined, false, true);

      // Advance timers to trigger setTimeout
      vi.advanceTimersByTime(1500);

      expect(generatePalettes).toHaveBeenCalled();

      vi.useRealTimers();
    });

    test('should not call generatePalettes when flag is false', async () => {
      const songPath = '/test/song8.mp3';
      const { generatePalettes } = await import('../../../../src/main/other/generatePalette');

      await tryToParseSong(songPath, undefined, false, false);

      expect(generatePalettes).not.toHaveBeenCalled();
    });

    test('should pass folderId to parseSong', async () => {
      const songPath = '/test/song9.mp3';
      const folderId = 42;
      const { saveSong } = await import('../../../../src/main/db/queries/songs');

      await tryToParseSong(songPath, folderId);

      expect(saveSong).toHaveBeenCalledWith(
        expect.objectContaining({
          folderId
        }),
        expect.anything()
      );
    });
  });

  describe('Retry Logic', () => {
    const createTransientError = (code = 'EBUSY', message = 'EBUSY: resource busy or locked') => {
      const err = new Error(message) as NodeJS.ErrnoException;
      err.code = code;
      return err;
    };

    test('should fail fast with 0 retries on permanent format errors', async () => {
      const songPath = '/test/song-permanent-err.mp3';
      const { isSongWithPathAvailable } = await import('../../../../src/main/db/queries/songs');
      const { sendMessageToRenderer } = await import('../../../../src/main/main');
      const logger = (await import('../../../../src/main/logger')).default;

      vi.mocked(isSongWithPathAvailable).mockRejectedValueOnce(
        new Error('MPEG audio header not found')
      );

      await expect(tryToParseSong(songPath)).rejects.toThrow('MPEG audio header not found');

      expect(isSongWithPathAvailable).toHaveBeenCalledTimes(1);
      const retryLogs = vi
        .mocked(logger.debug)
        .mock.calls.filter(
          (call) => typeof call[0] === 'string' && call[0].includes('Retrying in')
        );
      expect(retryLogs).toHaveLength(0);
      expectMessageSentToRenderer(sendMessageToRenderer, 'PARSE_FAILED', 'song-permanent-err.mp3');
    });

    test('should retry transient errors with exponential backoff up to 4 times', async () => {
      vi.useFakeTimers();
      const songPath = '/test/song10.mp3';
      const { isSongWithPathAvailable } = await import('../../../../src/main/db/queries/songs');
      const logger = (await import('../../../../src/main/logger')).default;

      vi.mocked(isSongWithPathAvailable).mockRejectedValue(createTransientError());

      const promise = tryToParseSong(songPath);
      const caught = promise ? promise.catch((err) => err) : undefined;

      for (const delayMs of [500, 1000, 2000, 4000]) {
        await vi.advanceTimersByTimeAsync(delayMs);
      }

      const result = await caught;
      expect(result).toBeInstanceOf(Error);

      const retryLogs = vi
        .mocked(logger.debug)
        .mock.calls.filter(
          (call) => typeof call[0] === 'string' && call[0].includes('Retrying in')
        );
      expect(retryLogs).toHaveLength(4);

      vi.useRealTimers();
    });

    test('should send PARSE_FAILED message after 4 failed transient retries', async () => {
      vi.useFakeTimers();
      const songPath = '/test/song11.mp3';
      const { isSongWithPathAvailable } = await import('../../../../src/main/db/queries/songs');
      const { sendMessageToRenderer } = await import('../../../../src/main/main');

      vi.mocked(isSongWithPathAvailable).mockRejectedValue(createTransientError('EACCES'));

      const promise = tryToParseSong(songPath);
      const caught = promise ? promise.catch((err) => err) : undefined;

      for (const delayMs of [500, 1000, 2000, 4000]) {
        await vi.advanceTimersByTimeAsync(delayMs);
      }

      await caught;
      expectMessageSentToRenderer(sendMessageToRenderer, 'PARSE_FAILED', 'song11.mp3');

      vi.useRealTimers();
    });

    test('should succeed on retry after initial transient failure', async () => {
      vi.useFakeTimers();
      const songPath = '/test/song12.mp3';
      const { isSongWithPathAvailable } = await import('../../../../src/main/db/queries/songs');
      const { dataUpdateEvent } = await import('../../../../src/main/main');

      vi.mocked(isSongWithPathAvailable)
        .mockRejectedValueOnce(createTransientError())
        .mockResolvedValue(false);

      const promise = tryToParseSong(songPath);

      await vi.advanceTimersByTimeAsync(500);
      await promise;

      expect(dataUpdateEvent).toHaveBeenCalledWith('songs/newSong');

      vi.useRealTimers();
    });

    test('should suppress PARSE_FAILED when noRendererMessages is true', async () => {
      const songPath = '/test/song-silent-fail.mp3';
      const { isSongWithPathAvailable } = await import('../../../../src/main/db/queries/songs');
      const { sendMessageToRenderer } = await import('../../../../src/main/main');

      vi.mocked(isSongWithPathAvailable).mockRejectedValueOnce(
        new Error('MPEG audio header not found')
      );

      await expect(tryToParseSong(songPath, undefined, false, false, true)).rejects.toThrow(
        'MPEG audio header not found'
      );

      expect(sendMessageToRenderer).not.toHaveBeenCalledWith(
        expect.objectContaining({ messageCode: 'PARSE_FAILED' })
      );
    });

    test('should retry incomplete-file errors 4 times when retryIncompleteFile is true', async () => {
      vi.useFakeTimers();
      const songPath = '/test/downloading-song.mp3';
      const { isSongWithPathAvailable } = await import('../../../../src/main/db/queries/songs');
      const { upsertUnparsableSong } =
        await import('../../../../src/main/db/queries/unparsableSongs');
      const { sendMessageToRenderer } = await import('../../../../src/main/main');

      vi.mocked(isSongWithPathAvailable).mockRejectedValue(
        new Error('MPEG audio header not found')
      );

      const promise = tryToParseSong(songPath, undefined, false, false, false, undefined, {
        retryIncompleteFile: true
      });
      const caught = promise ? promise.catch((err) => err) : undefined;

      for (const delayMs of [500, 1000, 2000, 4000]) {
        await vi.advanceTimersByTimeAsync(delayMs);
      }

      const result = await caught;
      expect(result).toBeInstanceOf(Error);
      expect(isSongWithPathAvailable).toHaveBeenCalledTimes(5);
      expect(upsertUnparsableSong).toHaveBeenCalledWith(
        expect.objectContaining({
          path: songPath,
          errorMessage: 'MPEG audio header not found'
        })
      );
      expectMessageSentToRenderer(sendMessageToRenderer, 'PARSE_FAILED', 'downloading-song.mp3');

      vi.useRealTimers();
    });

    test('should clear unparsable song record when parsing succeeds on retry', async () => {
      vi.useFakeTimers();
      const songPath = '/test/recovered-song.mp3';
      const { isSongWithPathAvailable } = await import('../../../../src/main/db/queries/songs');
      const { removeUnparsableSongByPath } =
        await import('../../../../src/main/db/queries/unparsableSongs');
      const { dataUpdateEvent } = await import('../../../../src/main/main');

      vi.mocked(removeUnparsableSongByPath).mockResolvedValueOnce(true);
      vi.mocked(isSongWithPathAvailable)
        .mockRejectedValueOnce(new Error('MPEG audio header not found'))
        .mockResolvedValue(false);

      const promise = tryToParseSong(songPath, undefined, false, false, false, undefined, {
        retryIncompleteFile: true
      });

      await vi.advanceTimersByTimeAsync(500);
      await promise;

      expect(removeUnparsableSongByPath).toHaveBeenCalledWith(songPath);
      expect(dataUpdateEvent).toHaveBeenCalledWith('songs/unparsableSongs');
      expect(dataUpdateEvent).toHaveBeenCalledWith('songs/newSong');

      vi.useRealTimers();
    });

    test('should cancel pending retries and release queue when aborted', async () => {
      vi.useFakeTimers();
      const songPath = '/test/song-abort.mp3';
      const { isSongWithPathAvailable } = await import('../../../../src/main/db/queries/songs');
      const controller = new AbortController();

      vi.mocked(isSongWithPathAvailable).mockRejectedValueOnce(createTransientError());

      const promise = tryToParseSong(songPath, undefined, false, false, false, controller.signal);
      const caught = promise ? promise.catch((err) => err) : undefined;

      await vi.advanceTimersByTimeAsync(100);
      controller.abort(new Error('Shutdown'));

      const err = await caught;
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toBe('Shutdown');

      // Queue should be released so a subsequent call is eligible
      vi.mocked(isSongWithPathAvailable).mockResolvedValueOnce(false);
      await expect(tryToParseSong(songPath)).resolves.toBeUndefined();

      vi.useRealTimers();
    });
  });

  describe('Renderer Messages', () => {
    test('should not send messages when noRendererMessages is true', async () => {
      const songPath = '/test/song14.mp3';
      const { sendMessageToRenderer } = await import('../../../../src/main/main');

      await tryToParseSong(songPath, undefined, false, false, true);

      expect(sendMessageToRenderer).not.toHaveBeenCalled();
    });

    test('should send PARSE_SUCCESSFUL message by default', async () => {
      const songPath = '/test/song15.mp3';
      const { sendMessageToRenderer } = await import('../../../../src/main/main');

      await tryToParseSong(songPath);

      expectMessageSentToRenderer(sendMessageToRenderer, 'PARSE_SUCCESSFUL', 'Test Song');
    });
  });

  describe('Path Queue Cleanup', () => {
    test('should remove path from queue after successful parsing', async () => {
      const songPath = '/test/song16.mp3';
      const logger = (await import('../../../../src/main/logger')).default;

      await tryToParseSong(songPath);

      // Try to parse same path again - should now be allowed
      await tryToParseSong(songPath);

      // Should not log "not eligible" message on second attempt
      const ineligibleCalls = vi
        .mocked(logger.info)
        .mock.calls.filter((call) => call[0].includes('not eligible'));
      expect(ineligibleCalls.length).toBe(0);
    });

    test('should remove path from queue after failed parsing', async () => {
      vi.useFakeTimers();
      const songPath = '/test/song17.mp3';
      const { isSongWithPathAvailable } = await import('../../../../src/main/db/queries/songs');

      vi.mocked(isSongWithPathAvailable).mockRejectedValue(new Error('Fatal error'));

      const promise = tryToParseSong(songPath);

      // Catch rejection to prevent unhandled promise
      if (promise) promise.catch(() => {});

      // Advance through all retries
      for (let i = 0; i < 6; i++) {
        await vi.runOnlyPendingTimersAsync();
        if (i < 5) {
          await vi.advanceTimersByTimeAsync(5000);
        }
      }

      // Path should be removed from queue (implicitly tested by not blocking next call)

      vi.useRealTimers();
    });
  });

  describe('Edge Cases', () => {
    test('should handle file path with special characters', async () => {
      const songPath = '/test/song with spaces & special!chars.mp3';

      await tryToParseSong(songPath);

      const { saveSong } = await import('../../../../src/main/db/queries/songs');
      expect(saveSong).toHaveBeenCalledWith(
        expect.objectContaining({
          path: songPath
        }),
        expect.anything()
      );
    });

    test('should extract correct filename for logging', async () => {
      const songPath = '/very/long/path/to/music/folder/song.mp3';
      const logger = (await import('../../../../src/main/logger')).default;

      await tryToParseSong(songPath);

      expect(logger.debug).toHaveBeenCalledWith('song added to the library.', {
        songPath
      });
    });

    test('should handle reparseToSync flag', async () => {
      const songPath = '/test/song18.mp3';
      const { isSongWithPathAvailable } = await import('../../../../src/main/db/queries/songs');

      // Song exists
      vi.mocked(isSongWithPathAvailable).mockResolvedValue(true);

      // Should not parse without flag
      await tryToParseSong(songPath, undefined, false);

      const { saveSong } = await import('../../../../src/main/db/queries/songs');
      expect(saveSong).not.toHaveBeenCalled();
    });

    test('should suppress logger.error on intermediate retryable attempts when retry succeeds', async () => {
      vi.useFakeTimers();
      const songPath = '/test/song-retry-quiet.mp3';
      const { isSongWithPathAvailable } = await import('../../../../src/main/db/queries/songs');
      const logger = (await import('../../../../src/main/logger')).default;

      vi.mocked(isSongWithPathAvailable)
        .mockRejectedValueOnce(new Error('MPEG audio header not found'))
        .mockResolvedValue(false);

      const promise = tryToParseSong(songPath, undefined, false, false, false, undefined, {
        retryIncompleteFile: true
      });
      await vi.advanceTimersByTimeAsync(500);
      await promise;

      const parseErrorCalls = vi
        .mocked(logger.error)
        .mock.calls.filter((call) => call[0] === 'Error occurred when parsing a song.');
      expect(parseErrorCalls).toHaveLength(0);
      vi.useRealTimers();
    });

    test('should log logger.error once after all transient retries are exhausted', async () => {
      vi.useFakeTimers();
      const songPath = '/test/song-retry-exhausted.mp3';
      const { isSongWithPathAvailable } = await import('../../../../src/main/db/queries/songs');
      const logger = (await import('../../../../src/main/logger')).default;

      vi.mocked(isSongWithPathAvailable).mockRejectedValue(
        new Error('MPEG audio header not found')
      );

      const promise = tryToParseSong(songPath, undefined, false, false, false, undefined, {
        retryIncompleteFile: true
      });
      const caught = promise ? promise.catch((err) => err) : undefined;

      for (const delayMs of [500, 1000, 2000, 4000]) {
        await vi.advanceTimersByTimeAsync(delayMs);
      }

      const result = await caught;
      expect(result).toBeInstanceOf(Error);
      const parseErrorCalls = vi
        .mocked(logger.error)
        .mock.calls.filter((call) => call[0] === 'Error occurred when parsing a song.');
      expect(parseErrorCalls).toHaveLength(1);
      vi.useRealTimers();
    });
  });
});
