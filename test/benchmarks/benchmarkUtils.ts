import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export interface BenchmarkConfig {
  songsDir: string;
  normalizedSongsDir: string;
  description?: string;
  keepData: boolean;
  skipFeatures: boolean;
  customOutputPath?: string;
}

export interface MemorySnapshot {
  label: string;
  rssMB: number;
  heapUsedMB: number;
  heapTotalMB: number;
  externalMB: number;
  arrayBuffersMB: number;
}

export interface TimingStats {
  count: number;
  totalMs: number;
  minMs: number;
  meanMs: number;
  medianMs: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
}

export interface BenchmarkReport {
  version: 1;
  timestamp: string;
  description?: string;
  songsDir: string;
  normalizedSongsDir: string;
  environment: {
    node: string;
    platform: NodeJS.Platform;
    arch: string;
    cpuModel: string;
    cpuCount: number;
    totalMemoryGB: number;
  };
  stages: {
    dbInitMs: number;
    folderScanMs: number;
    folderImportMs: number;
    paletteGenerationMs: number;
    featureIndexingMs: number | null;
    featureIndexingStatus: 'completed' | 'skipped';
    featureIndexingSkipReason?: string;
    totalBenchmarkMs: number;
  };
  throughput: {
    songsPerSec: number;
    msPerSong: number;
    featureSongsPerSec: number | null;
  };
  perSongStats: TimingStats;
  featurePerSongStats: TimingStats | null;
  slowestSongs: Array<{ index: number; songPath: string; durationMs: number }>;
  parseFailures: Array<{ name: string; path: string }>;
  counts: {
    discoveredFolders: number;
    discoveredSongs: number;
    folders: number;
    songs: number;
    albums: number;
    artists: number;
    genres: number;
    artworks: number;
    palettes: number;
    audioFeatures: number;
    unparsableSongs: number;
    artworkFilesOnDisk: number;
  };
  memoryCheckpoints: MemorySnapshot[];
  peakRssMB: number;
}

export interface PreviousReportMatch {
  report: BenchmarkReport;
  filePath: string;
}

const round2 = (value: number): number => Number(value.toFixed(2));

export const normalizeBenchmarkPath = (targetPath: string): string => {
  const resolved = path.resolve(targetPath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
};

/** Validates required and optional benchmark environment variables. */
export const resolveBenchmarkConfig = (): BenchmarkConfig => {
  const rawDir = process.env.BENCHMARK_SONGS_DIR?.trim();
  if (!rawDir) {
    throw new Error(
      'BENCHMARK_SONGS_DIR environment variable is required. Set BENCHMARK_SONGS_DIR to a valid songs folder path before running `npm run benchmark`.'
    );
  }

  const songsDir = path.resolve(rawDir);
  if (!fsSync.existsSync(songsDir)) {
    throw new Error(`BENCHMARK_SONGS_DIR does not exist: ${songsDir}`);
  }

  const stat = fsSync.statSync(songsDir);
  if (!stat.isDirectory()) {
    throw new Error(`BENCHMARK_SONGS_DIR is not a directory: ${songsDir}`);
  }

  return {
    songsDir,
    normalizedSongsDir: normalizeBenchmarkPath(songsDir),
    description: process.env.BENCHMARK_DESCRIPTION?.trim() || undefined,
    keepData: process.env.BENCHMARK_KEEP_DATA === 'true',
    skipFeatures: process.env.BENCHMARK_SKIP_FEATURES === 'true',
    customOutputPath: process.env.BENCHMARK_OUTPUT_PATH?.trim() || undefined
  };
};

type ParsedRunLabel =
  | { kind: 'generic'; run: number }
  | { kind: 'named'; base: string; run: number };

const parseRunLabel = (raw: string): ParsedRunLabel => {
  const trimmed = raw.trim();
  const genericMatch = trimmed.match(/^run-(\d+)$/);
  if (genericMatch) {
    return { kind: 'generic', run: Number(genericMatch[1]) };
  }

  const suffixedMatch = trimmed.match(/^(.+?)\s+\(run-(\d+)\)$/);
  if (suffixedMatch) {
    return { kind: 'named', base: suffixedMatch[1].trim(), run: Number(suffixedMatch[2]) };
  }

  return { kind: 'named', base: trimmed, run: 1 };
};

/**
 * Resolves the description for the current benchmark run. Continues the previous run's label with
 * `(run-N)` (or generic `run-N`) when no new description is provided, or when the explicit
 * description still matches the previous base name.
 */
export const resolveNextDescription = (
  explicitDescription?: string,
  previousDescription?: string
): string => {
  const explicit = explicitDescription?.trim() || undefined;
  const previous = previousDescription?.trim() || undefined;

  if (!explicit) {
    if (!previous) return 'run-1';
    const prev = parseRunLabel(previous);
    return prev.kind === 'generic' ? `run-${prev.run + 1}` : `${prev.base} (run-${prev.run + 1})`;
  }

  if (!previous) return explicit;

  const prev = parseRunLabel(previous);
  const curr = parseRunLabel(explicit);

  if (curr.kind === 'generic' && prev.kind === 'generic') {
    return `run-${prev.run + 1}`;
  }
  if (curr.kind === 'named' && prev.kind === 'named' && curr.base === prev.base) {
    return `${prev.base} (run-${prev.run + 1})`;
  }

  return explicit;
};

export const captureMemorySnapshot = (label: string): MemorySnapshot => {
  const usage = process.memoryUsage();
  const toMB = (bytes: number) => round2(bytes / 1024 / 1024);

  return {
    label,
    rssMB: toMB(usage.rss),
    heapUsedMB: toMB(usage.heapUsed),
    heapTotalMB: toMB(usage.heapTotal),
    externalMB: toMB(usage.external),
    arrayBuffersMB: toMB(usage.arrayBuffers)
  };
};

const percentile = (sorted: number[], p: number): number => {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return round2(sorted[idx]);
};

export const computeTimingStats = (durationsMs: number[]): TimingStats => {
  if (durationsMs.length === 0) {
    return {
      count: 0,
      totalMs: 0,
      minMs: 0,
      meanMs: 0,
      medianMs: 0,
      p95Ms: 0,
      p99Ms: 0,
      maxMs: 0
    };
  }

  const sorted = [...durationsMs].sort((a, b) => a - b);
  const total = sorted.reduce((acc, value) => acc + value, 0);

  return {
    count: sorted.length,
    totalMs: round2(total),
    minMs: round2(sorted[0]),
    meanMs: round2(total / sorted.length),
    medianMs: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: round2(sorted[sorted.length - 1])
  };
};

export const getEnvironmentInfo = (): BenchmarkReport['environment'] => {
  const cpus = os.cpus();
  return {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpuModel: cpus[0]?.model ?? 'unknown',
    cpuCount: cpus.length,
    totalMemoryGB: round2(os.totalmem() / 1024 / 1024 / 1024)
  };
};

const isBenchmarkReport = (value: unknown): value is BenchmarkReport => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<BenchmarkReport>;
  return (
    candidate.version === 1 &&
    typeof candidate.timestamp === 'string' &&
    typeof candidate.normalizedSongsDir === 'string' &&
    typeof candidate.stages === 'object' &&
    typeof candidate.throughput === 'object'
  );
};

/** Finds the latest saved report matching `normalizedSongsDir`. */
export const loadPreviousReport = async (
  reportsDir: string,
  normalizedSongsDir: string
): Promise<PreviousReportMatch | undefined> => {
  if (!fsSync.existsSync(reportsDir)) return undefined;

  const entries = await fs.readdir(reportsDir, { withFileTypes: true });
  const jsonFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => path.join(reportsDir, entry.name));

  const matches: PreviousReportMatch[] = [];
  for (const filePath of jsonFiles) {
    try {
      const raw = await fs.readFile(filePath, 'utf-8');
      const parsed: unknown = JSON.parse(raw);
      if (isBenchmarkReport(parsed) && parsed.normalizedSongsDir === normalizedSongsDir) {
        matches.push({ report: parsed, filePath });
      }
    } catch {
      // Ignore malformed or unrelated JSON files in reports directory
    }
  }

  matches.sort((a, b) => b.report.timestamp.localeCompare(a.report.timestamp));
  return matches[0];
};

export const saveBenchmarkReport = async (
  report: BenchmarkReport,
  reportsDir: string,
  customOutputPath?: string
): Promise<string> => {
  await fs.mkdir(reportsDir, { recursive: true });
  const safeTimestamp = report.timestamp.replace(/[:.]/g, '-');
  const defaultPath = path.join(reportsDir, `benchmark-${safeTimestamp}.json`);
  const serialized = JSON.stringify(report, null, 2);

  await fs.writeFile(defaultPath, serialized, 'utf-8');

  if (customOutputPath) {
    const resolvedCustom = path.resolve(customOutputPath);
    await fs.mkdir(path.dirname(resolvedCustom), { recursive: true });
    await fs.writeFile(resolvedCustom, serialized, 'utf-8');
  }

  return defaultPath;
};

const formatDuration = (ms: number | null): string => {
  if (ms === null) return 'skipped';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s (${ms.toFixed(0)}ms)`;
  return `${ms.toFixed(1)}ms`;
};

const formatDelta = (
  current: number | null,
  previous: number | null,
  unit: string,
  higherIsBetter = false
): string => {
  if (current === null || previous === null) return 'n/a';
  const diff = current - previous;
  const pct = previous !== 0 ? (diff / previous) * 100 : 0;
  const sign = diff > 0 ? '+' : '';
  const direction =
    Math.abs(diff) < 0.01 ? 'same' : diff > 0 === higherIsBetter ? 'better' : 'slower/higher';
  return `${sign}${diff.toFixed(2)}${unit} (${sign}${pct.toFixed(1)}%, ${direction})`;
};

export const printBenchmarkSummary = (
  report: BenchmarkReport,
  savedPath: string,
  previous?: PreviousReportMatch
): void => {
  const lines: string[] = [
    '',
    '==================== NORA FOLDER BENCHMARK ====================',
    `Description : ${report.description ?? 'none'}`,
    `Folder      : ${report.songsDir}`,
    `Timestamp   : ${report.timestamp}`,
    `Environment : Node ${report.environment.node} | ${report.environment.platform}-${report.environment.arch} | ${report.environment.cpuCount}x ${report.environment.cpuModel}`,
    '',
    '--- Stage Timings ---',
    `DB Init & Migrations : ${formatDuration(report.stages.dbInitMs)}`,
    `Folder Structure Scan: ${formatDuration(report.stages.folderScanMs)} (${report.counts.discoveredFolders} folders, ${report.counts.discoveredSongs} songs)`,
    `Folder Import & Parse: ${formatDuration(report.stages.folderImportMs)}`,
    `Palette Generation   : ${formatDuration(report.stages.paletteGenerationMs)}`,
    `Audio Feature Index  : ${formatDuration(report.stages.featureIndexingMs)}${
      report.stages.featureIndexingStatus === 'skipped' && report.stages.featureIndexingSkipReason
        ? ` (${report.stages.featureIndexingSkipReason})`
        : ''
    }`,
    `Total Benchmark Time : ${formatDuration(report.stages.totalBenchmarkMs)}`,
    '',
    '--- Throughput & Per-Song Parsing ---',
    `Throughput  : ${report.throughput.songsPerSec} songs/s (${report.throughput.msPerSong} ms/song)`,
    `Per-Song    : min=${report.perSongStats.minMs}ms | p50=${report.perSongStats.medianMs}ms | mean=${report.perSongStats.meanMs}ms | p95=${report.perSongStats.p95Ms}ms | p99=${report.perSongStats.p99Ms}ms | max=${report.perSongStats.maxMs}ms`
  ];

  if (report.featurePerSongStats && report.throughput.featureSongsPerSec !== null) {
    lines.push(
      `Feature DSP : ${report.throughput.featureSongsPerSec} songs/s | p50=${report.featurePerSongStats.medianMs}ms | p95=${report.featurePerSongStats.p95Ms}ms | max=${report.featurePerSongStats.maxMs}ms`
    );
  }

  if (report.slowestSongs.length > 0) {
    lines.push('', '--- Slowest Songs ---');
    for (const item of report.slowestSongs) {
      lines.push(`  #${item.index + 1} (${item.durationMs}ms): ${path.basename(item.songPath)}`);
    }
  }

  if (report.parseFailures.length > 0) {
    lines.push('', `--- Parse Failures (${report.parseFailures.length}) ---`);
    for (const failure of report.parseFailures) {
      lines.push(`  - ${failure.name}: ${failure.path}`);
    }
  }

  lines.push(
    '',
    '--- DB & Artwork Audit ---',
    `Folders=${report.counts.folders} | Songs=${report.counts.songs} | Albums=${report.counts.albums} | Artists=${report.counts.artists} | Genres=${report.counts.genres}`,
    `Artworks=${report.counts.artworks} (${report.counts.artworkFilesOnDisk} files on disk) | Palettes=${report.counts.palettes} | AudioFeatures=${report.counts.audioFeatures} | Unparsable=${report.counts.unparsableSongs}`,
    '',
    '--- Memory Checkpoints ---'
  );

  for (const snap of report.memoryCheckpoints) {
    lines.push(
      `  ${snap.label.padEnd(22)} RSS=${snap.rssMB}MB | Heap=${snap.heapUsedMB}/${snap.heapTotalMB}MB | Ext=${snap.externalMB}MB | AB=${snap.arrayBuffersMB}MB`
    );
  }
  lines.push(`Peak RSS    : ${report.peakRssMB} MB`);

  if (previous) {
    const prev = previous.report;
    lines.push(
      '',
      `--- Comparison vs Previous Run (${prev.timestamp}) ---`,
      ...(prev.description ? [`Baseline Desc        : ${prev.description}`] : []),
      `Baseline File        : ${previous.filePath}`,
      `Total Benchmark Time : ${formatDelta(report.stages.totalBenchmarkMs, prev.stages.totalBenchmarkMs, 'ms')}`,
      `Folder Scan          : ${formatDelta(report.stages.folderScanMs, prev.stages.folderScanMs, 'ms')}`,
      `Folder Import & Parse: ${formatDelta(report.stages.folderImportMs, prev.stages.folderImportMs, 'ms')}`,
      `Palette Generation   : ${formatDelta(report.stages.paletteGenerationMs, prev.stages.paletteGenerationMs, 'ms')}`,
      `Feature Indexing     : ${formatDelta(report.stages.featureIndexingMs, prev.stages.featureIndexingMs, 'ms')}`,
      `Import Throughput    : ${formatDelta(report.throughput.songsPerSec, prev.throughput.songsPerSec, ' songs/s', true)}`,
      `Per-Song p50         : ${formatDelta(report.perSongStats.medianMs, prev.perSongStats.medianMs, 'ms')}`,
      `Per-Song p95         : ${formatDelta(report.perSongStats.p95Ms, prev.perSongStats.p95Ms, 'ms')}`,
      `Peak RSS             : ${formatDelta(report.peakRssMB, prev.peakRssMB, 'MB')}`
    );
  } else {
    lines.push('', '--- Comparison ---', 'No previous baseline report found for this folder.');
  }

  lines.push(
    '',
    `Report saved: ${savedPath}`,
    '==============================================================='
  );

  console.log(lines.join('\n'));
};
