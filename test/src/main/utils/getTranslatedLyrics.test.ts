import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockTranslate = vi.fn();
const mockSendMessageToRenderer = vi.fn();
let cachedLyrics: SongLyrics | undefined;

vi.mock('@vitalets/google-translate-api', () => ({
  translate: (...args: unknown[]) => mockTranslate(...args)
}));

vi.mock('../../../../src/main/logger', () => ({
  default: { debug: vi.fn() }
}));

vi.mock('../../../../src/main/main', () => ({
  sendMessageToRenderer: (...args: unknown[]) => mockSendMessageToRenderer(...args)
}));

vi.mock('../../../../src/main/core/getSongLyrics', () => ({
  getCachedLyrics: () => cachedLyrics,
  updateCachedLyrics: vi.fn()
}));

vi.mock('../../../../src/main/core/saveLyricsToLrcFile', async () => {
  vi.doMock('@main/db/queries/settings', () => ({ getUserSettings: vi.fn() }));
  vi.doMock('../../../../src/main/fs/resolveFilePaths', () => ({}));
  return vi.importActual('../../../../src/main/core/saveLyricsToLrcFile');
});

import parseLyrics from '../../../../src/common/parseLyrics';
import getTranslatedLyrics from '../../../../src/main/utils/getTranslatedLyrics';

describe('getTranslatedLyrics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cachedLyrics = {
      title: 'Test Song',
      source: 'IN_SONG_LYRICS',
      isOfflineLyricsAvailable: true,
      lyricsType: 'SYNCED',
      lyrics: parseLyrics('[00:05.50] Hello\n[00:12.25] Good night\n[00:20.00] Goodbye')
    };
    mockTranslate.mockResolvedValue({
      raw: {
        src: 'en',
        sentences: [{ trans: 'Hola\n' }, { trans: 'Buenas noches\n' }, { trans: 'Adiós' }]
      }
    });
  });

  it('should keep every line once and add its translation', async () => {
    const result = await getTranslatedLyrics('es');

    expect(
      result?.lyrics.parsedLyrics.map((line) => [
        line.start,
        line.originalText,
        ...line.translatedTexts.map((translated) => translated.text)
      ])
    ).toEqual([
      [5.5, 'Hello', 'Hola'],
      [12.25, 'Good night', 'Buenas noches'],
      [20, 'Goodbye', 'Adiós']
    ]);
  });

  it('should report the translation once', async () => {
    await getTranslatedLyrics('es');

    expect(mockSendMessageToRenderer.mock.calls).toEqual([
      [{ messageCode: 'LYRICS_TRANSLATION_SUCCESS' }]
    ]);
  });
});
