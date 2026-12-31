import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getCachedLyricsMock, updateCachedLyricsMock, sendMessageToRendererMock, translateMock } =
  vi.hoisted(() => ({
    getCachedLyricsMock: vi.fn(),
    updateCachedLyricsMock: vi.fn(),
    sendMessageToRendererMock: vi.fn(),
    translateMock: vi.fn()
  }));

vi.mock('@vitalets/google-translate-api', () => ({
  translate: translateMock
}));

vi.mock('../../../../src/main/core/getSongLyrics', () => ({
  getCachedLyrics: getCachedLyricsMock,
  updateCachedLyrics: updateCachedLyricsMock
}));

vi.mock('../../../../src/main/main', () => ({
  sendMessageToRenderer: sendMessageToRendererMock
}));

vi.mock('@main/db/queries/settings', () => ({
  getUserSettings: vi.fn()
}));

vi.mock('../../../../src/main/fs/resolveFilePaths', () => ({
  removeDefaultAppProtocolFromFilePath: (p: string) => p.replace(/^nora:\/\/localfiles\//, '')
}));

vi.mock('../../../../src/main/logger', () => ({
  default: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    verbose: vi.fn()
  }
}));

import parseLyrics from '../../../../src/common/parseLyrics';
import getTranslatedLyrics from '../../../../src/main/utils/getTranslatedLyrics';

describe('getTranslatedLyrics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('builds, parses, caches, and notifies once without duplicating lines', async () => {
    const cachedLyrics: SongLyrics = {
      title: 'Test Song',
      source: 'IN_SONG_LYRICS',
      isOfflineLyricsAvailable: false,
      lyrics: parseLyrics('[00:05.00] First line\n[00:10.00] Second line\n[00:15.00] Third line')
    };

    getCachedLyricsMock.mockReturnValue(cachedLyrics);
    translateMock.mockResolvedValue({
      raw: {
        src: 'en',
        sentences: [
          { trans: 'Erste Zeile\n' },
          { trans: 'Zweite Zeile\n' },
          { trans: 'Dritte Zeile' }
        ]
      }
    });

    const result = await getTranslatedLyrics('de');

    expect(result?.lyrics.parsedLyrics).toHaveLength(3);
    expect(result?.lyrics.parsedLyrics.map((line) => line.originalText)).toEqual([
      'First line',
      'Second line',
      'Third line'
    ]);
    expect(result?.lyrics.parsedLyrics.map((line) => line.translatedTexts)).toEqual([
      [{ lang: 'de', text: 'Erste Zeile' }],
      [{ lang: 'de', text: 'Zweite Zeile' }],
      [{ lang: 'de', text: 'Dritte Zeile' }]
    ]);
    expect(updateCachedLyricsMock).toHaveBeenCalledTimes(1);
    expect(sendMessageToRendererMock).toHaveBeenCalledTimes(1);
    expect(sendMessageToRendererMock).toHaveBeenCalledWith({
      messageCode: 'LYRICS_TRANSLATION_SUCCESS'
    });
  });
});
