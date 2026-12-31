import { describe, expect, test, vi } from 'vitest';

import {
  type BenchmarkReport,
  printBenchmarkSummary,
  resolveNextDescription
} from './benchmarkUtils';

const createReport = (overrides: Partial<BenchmarkReport> = {}): BenchmarkReport => ({
  version: 1,
  timestamp: '2026-12-20T12:00:00.000Z',
  songsDir: 'D:\\Music',
  normalizedSongsDir: 'd:\\music',
  environment: {
    node: 'v24.0.0',
    platform: 'win32',
    arch: 'x64',
    cpuModel: 'Test CPU',
    cpuCount: 8,
    totalMemoryGB: 16
  },
  stages: {
    dbInitMs: 100,
    folderScanMs: 10,
    folderImportMs: 1000,
    paletteGenerationMs: 200,
    featureIndexingMs: 300,
    featureIndexingStatus: 'completed',
    totalBenchmarkMs: 1610
  },
  throughput: {
    songsPerSec: 10,
    msPerSong: 100,
    featureSongsPerSec: 33.33
  },
  perSongStats: {
    count: 10,
    totalMs: 1000,
    minMs: 50,
    meanMs: 100,
    medianMs: 95,
    p95Ms: 150,
    p99Ms: 180,
    maxMs: 200
  },
  featurePerSongStats: null,
  slowestSongs: [],
  parseFailures: [],
  counts: {
    discoveredFolders: 1,
    discoveredSongs: 10,
    folders: 1,
    songs: 10,
    albums: 1,
    artists: 1,
    genres: 1,
    artworks: 20,
    palettes: 10,
    audioFeatures: 10,
    unparsableSongs: 0,
    artworkFilesOnDisk: 20
  },
  memoryCheckpoints: [],
  peakRssMB: 256,
  ...overrides
});

describe('resolveNextDescription', () => {
  test('defaults to generic run-1 and increments run-N when unset', () => {
    expect(resolveNextDescription(undefined, undefined)).toBe('run-1');
    expect(resolveNextDescription('', '')).toBe('run-1');
    expect(resolveNextDescription('   ', undefined)).toBe('run-1');
    expect(resolveNextDescription(undefined, 'run-1')).toBe('run-2');
    expect(resolveNextDescription(undefined, 'run-2')).toBe('run-3');
  });

  test('uses explicit new description and overrides generic or previous named labels', () => {
    expect(resolveNextDescription('effort 0', undefined)).toBe('effort 0');
    expect(resolveNextDescription('effort 0', 'run-2')).toBe('effort 0');
    expect(resolveNextDescription('with clone', 'effort 0 (run-3)')).toBe('with clone');
    expect(resolveNextDescription('  trimmed label  ', 'run-1')).toBe('trimmed label');
  });

  test('continues previous named description with (run-N) without stacking suffixes', () => {
    expect(resolveNextDescription(undefined, 'effort 0')).toBe('effort 0 (run-2)');
    expect(resolveNextDescription(undefined, 'effort 0 (run-2)')).toBe('effort 0 (run-3)');
    expect(resolveNextDescription(undefined, 'effort 0 (run-10)')).toBe('effort 0 (run-11)');
  });

  test('auto-increments when explicit description matches previous base description', () => {
    expect(resolveNextDescription('effort 0', 'effort 0')).toBe('effort 0 (run-2)');
    expect(resolveNextDescription('effort 0', 'effort 0 (run-2)')).toBe('effort 0 (run-3)');
    expect(resolveNextDescription('run-1', 'run-2')).toBe('run-3');
  });
});

describe('printBenchmarkSummary', () => {
  test('prints description and previous baseline description when present', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      const previous = createReport({
        timestamp: '2026-12-20T11:00:00.000Z',
        description: 'effort 0'
      });
      const current = createReport({
        description: 'effort 0 (run-2)'
      });

      printBenchmarkSummary(current, 'test/benchmarks/reports/current.json', {
        report: previous,
        filePath: 'test/benchmarks/reports/prev.json'
      });

      const output = logSpy.mock.calls.flat().join('\n');
      expect(output).toContain('Description : effort 0 (run-2)');
      expect(output).toContain('Baseline Desc        : effort 0');
    } finally {
      logSpy.mockRestore();
    }
  });

  test('omits Baseline Desc for legacy reports without a description', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      const previous = createReport({ description: undefined });
      const current = createReport({ description: 'new label' });

      printBenchmarkSummary(current, 'test/benchmarks/reports/current.json', {
        report: previous,
        filePath: 'test/benchmarks/reports/prev.json'
      });

      const output = logSpy.mock.calls.flat().join('\n');
      expect(output).toContain('Description : new label');
      expect(output).not.toContain('Baseline Desc');
    } finally {
      logSpy.mockRestore();
    }
  });
});
