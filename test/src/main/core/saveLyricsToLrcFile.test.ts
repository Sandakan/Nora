import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetUserSettings = vi.fn();
const mockShowSaveDialog = vi.fn();

vi.mock('../../../../src/main/logger', () => ({
  default: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    verbose: vi.fn()
  }
}));

vi.mock('@main/db/queries/settings', () => ({
  getUserSettings: (...args: unknown[]) => mockGetUserSettings(...args)
}));

vi.mock('../../../../src/main/main', () => ({
  showSaveDialog: (...args: unknown[]) => mockShowSaveDialog(...args)
}));

vi.mock('../../../../src/main/fs/resolveFilePaths', () => ({
  removeDefaultAppProtocolFromFilePath: (p: string) => p.replace(/^nora:\/\/localfiles\//, '')
}));

import parseLyrics from '../../../../src/common/parseLyrics';
import saveLyricsToLRCFile, {
  convertLyricsToLrcFormat,
  getLrcFileSaveDirectory,
  saveLyricsToLrcFileWithDialog
} from '../../../../src/main/core/saveLyricsToLrcFile';

const createSampleLyrics = (overrides: Partial<SongLyrics> = {}): SongLyrics => ({
  title: 'Test Song',
  source: 'IN_SONG_LYRICS',
  isOfflineLyricsAvailable: true,
  lyricsType: 'SYNCED',
  lyrics: {
    isSynced: true,
    isTranslated: false,
    isRomanized: false,
    isReset: false,
    parsedLyrics: [
      {
        originalText: 'First line',
        translatedTexts: [],
        start: 5.5,
        isEnhancedSynced: false,
        convertedLyrics: ''
      },
      {
        originalText: 'Second line',
        translatedTexts: [],
        start: 12.25,
        isEnhancedSynced: false,
        convertedLyrics: ''
      }
    ],
    unparsedLyrics:
      '[ti:Test Song]\n[ar:Test Artist]\n[al:Test Album]\n[00:05.50] First line\n[00:12.25] Second line',
    translatedLanguages: [],
    offset: 0
  },
  ...overrides
});

describe('saveLyricsToLrcFile', () => {
  let tempDir: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nora-lrc-test-'));
    mockGetUserSettings.mockResolvedValue({ customLrcFilesSaveLocation: '' });
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  describe('convertLyricsToLrcFormat', () => {
    it('formats metadata tags and synced lyric lines', () => {
      const lrc = convertLyricsToLrcFormat(createSampleLyrics());
      expect(lrc).toContain('[ti:Test Song]');
      expect(lrc).toContain('[ar:Test Artist]');
      expect(lrc).toContain('[al:Test Album]');
      expect(lrc).toContain('[00:05.50] First line');
      expect(lrc).toContain('[00:12.25] Second line');
    });

    const saveAndRead = (lrc: string) => {
      const lyrics = parseLyrics(lrc);
      return parseLyrics(convertLyricsToLrcFormat(createSampleLyrics({ lyrics })));
    };

    it('keeps the time of every hundredth of a second', () => {
      const times = Array.from({ length: 200 }, (_, i) => (59 + i / 100).toFixed(2));
      const lrc = times.map((time) => `[00:${time}] Line at ${time}`).join('\n');

      const { parsedLyrics } = saveAndRead(lrc);

      expect(parsedLyrics.map((line) => line.start?.toFixed(2))).toEqual(times);
    });

    it('keeps the times of the words in enhanced synced lyrics', () => {
      const lyrics = parseLyrics('[00:12.05]<00:12.05> First <00:12.29> words');
      const lrc = convertLyricsToLrcFormat(createSampleLyrics({ lyrics }));

      expect(lrc).toContain('[00:12.05] <00:12.05> First <00:12.29> words');
    });

    it('writes the offset in milliseconds', () => {
      const lrc = '[offset:-250]\n[00:12.05] First';
      const lyrics = parseLyrics(lrc);

      expect(convertLyricsToLrcFormat(createSampleLyrics({ lyrics }))).toContain('[offset:-250]');
      expect(saveAndRead(lrc).offset).toBe(-0.25);
    });

    it('keeps unsynced lyrics unsynced', () => {
      const { isSynced, parsedLyrics } = saveAndRead(
        'First line\n[lang:de] Erste Zeile\nSecond line\n[lang:de] Zweite Zeile'
      );

      expect(isSynced).toBe(false);
      expect(parsedLyrics.map((line) => line.originalText)).toEqual(['First line', 'Second line']);
      expect(parsedLyrics.map((line) => line.translatedTexts)).toEqual([
        [{ lang: 'de', text: 'Erste Zeile' }],
        [{ lang: 'de', text: 'Zweite Zeile' }]
      ]);
    });

    it('round-trips synced translated lyrics with regional language tags', () => {
      const initial = parseLyrics(
        '[00:05.50] Original line\n[00:05.50][lang:pt-PT] Linha traduzida'
      );
      const serialized = convertLyricsToLrcFormat(createSampleLyrics({ lyrics: initial }));
      const reparsed = parseLyrics(serialized);

      expect(serialized).toContain('[00:05.50][lang:pt-PT] Linha traduzida');
      expect(reparsed.isSynced).toBe(true);
      expect(reparsed.isTranslated).toBe(true);
      expect(reparsed.translatedLanguages).toEqual(['pt-PT']);
      expect(reparsed.parsedLyrics[0].translatedTexts).toEqual([
        { lang: 'pt-PT', text: 'Linha traduzida' }
      ]);
    });
  });

  describe('getLrcFileSaveDirectory', () => {
    it('uses song directory when customLrcFilesSaveLocation is empty', async () => {
      const songPath = path.join(tempDir, 'track.flac');
      const result = await getLrcFileSaveDirectory(songPath, 'track.flac');
      expect(result).toBe(path.join(tempDir, 'track.lrc'));
    });

    it('uses customLrcFilesSaveLocation when configured', async () => {
      const customDir = path.join(tempDir, 'custom-lrc');
      mockGetUserSettings.mockResolvedValue({ customLrcFilesSaveLocation: customDir });

      const songPath = path.join(tempDir, 'songs', 'track.flac');
      const result = await getLrcFileSaveDirectory(songPath, 'track.flac');
      expect(result).toBe(path.join(customDir, 'track.lrc'));
    });
  });

  describe('saveLyricsToLRCFile', () => {
    it('writes LRC file to resolved directory', async () => {
      const songPath = path.join(tempDir, 'my-track.flac');
      await saveLyricsToLRCFile(songPath, createSampleLyrics());

      const written = await fs.readFile(path.join(tempDir, 'my-track.lrc'), 'utf8');
      expect(written).toContain('[ti:Test Song]');
      expect(written).toContain('[00:05.50] First line');
    });
  });

  describe('saveLyricsToLrcFileWithDialog', () => {
    it('defaults dialog path to customLrcFilesSaveLocation and saves to chosen path', async () => {
      const customDir = path.join(tempDir, 'lrc-out');
      await fs.mkdir(customDir, { recursive: true });
      mockGetUserSettings.mockResolvedValue({ customLrcFilesSaveLocation: customDir });

      const chosenPath = path.join(customDir, 'custom-name.lrc');
      mockShowSaveDialog.mockResolvedValue(chosenPath);

      const songPath = `nora://localfiles/${path.join(tempDir, 'track.flac')}`;
      const result = await saveLyricsToLrcFileWithDialog(songPath, createSampleLyrics());

      expect(mockShowSaveDialog).toHaveBeenCalledWith(
        expect.objectContaining({
          defaultPath: path.join(customDir, 'track.lrc'),
          filters: [{ name: 'LRC Lyrics', extensions: ['lrc'] }]
        })
      );
      expect(result).toEqual({ saved: true, filePath: chosenPath });

      const content = await fs.readFile(chosenPath, 'utf8');
      expect(content).toContain('[00:05.50] First line');
    });

    it('returns { saved: false } when user cancels the Save As dialog', async () => {
      mockShowSaveDialog.mockRejectedValue(new Error('PROMPT_CLOSED_BEFORE_INPUT'));

      const songPath = path.join(tempDir, 'track.flac');
      const result = await saveLyricsToLrcFileWithDialog(songPath, createSampleLyrics());

      expect(result).toEqual({ saved: false });
      const files = await fs.readdir(tempDir);
      expect(files).toEqual([]);
    });

    it('returns { saved: false } without opening dialog when lyrics are empty', async () => {
      const emptyLyrics = createSampleLyrics({
        lyrics: {
          isSynced: false,
          isTranslated: false,
          isRomanized: false,
          isReset: false,
          parsedLyrics: [],
          unparsedLyrics: '',
          translatedLanguages: [],
          offset: 0
        }
      });

      const result = await saveLyricsToLrcFileWithDialog(
        path.join(tempDir, 'track.flac'),
        emptyLyrics
      );

      expect(mockShowSaveDialog).not.toHaveBeenCalled();
      expect(result).toEqual({ saved: false });
    });
  });
});
