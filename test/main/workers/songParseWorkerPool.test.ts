import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import { describe, expect, it, vi } from 'vitest';

vi.mock('@main/logger', () => ({
  default: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

vi.mock('@main/filesystem', () => ({
  DEFAULT_ARTWORK_SAVE_LOCATION: os.tmpdir(),
  DEFAULT_FILE_URL: 'nora://localFiles'
}));

vi.mock('@main/db/db', () => ({
  db: {}
}));

vi.mock('@main/db/queries/artworks', () => ({
  deleteArtworks: vi.fn(),
  getArtworksByPaths: vi.fn(),
  saveArtworks: vi.fn()
}));

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn(() => os.tmpdir())
  }
}));

import { cleanupStaleArtworkTempFiles } from '@main/other/artworks';
import {
  getDefaultWorkerCount,
  resolveEffectiveWorkerCount,
  shutdownWorkerPool
} from '@main/workers/songParseWorkerPool';

describe('songParseWorkerPool', () => {
  it('computes balanced default worker count within [2, 4]', () => {
    expect(getDefaultWorkerCount(2)).toBe(2);
    expect(getDefaultWorkerCount(4)).toBe(2);
    expect(getDefaultWorkerCount(6)).toBe(4);
    expect(getDefaultWorkerCount(12)).toBe(4);
    expect(getDefaultWorkerCount(32)).toBe(4);
  });

  it('respects NORA_PARSE_WORKERS env override and clamps to [1, parallelism - 1]', () => {
    expect(resolveEffectiveWorkerCount(2, '6', 12)).toBe(6);
    expect(resolveEffectiveWorkerCount(2, '99', 8)).toBe(7);
    expect(resolveEffectiveWorkerCount(4, '0', 12)).toBe(4);
    expect(resolveEffectiveWorkerCount(0, '', 12)).toBe(4);
    expect(resolveEffectiveWorkerCount(0, undefined, 1)).toBe(1);
  });

  it('respects explicit user preference when env override is unset', () => {
    expect(resolveEffectiveWorkerCount(1, undefined, 12)).toBe(1);
    expect(resolveEffectiveWorkerCount(8, undefined, 12)).toBe(8);
    expect(resolveEffectiveWorkerCount(16, undefined, 6)).toBe(5);
  });

  it('shuts down cleanly when no workers are active', async () => {
    await expect(shutdownWorkerPool()).resolves.toBeUndefined();
  });

  it('removes stale *.tmp.webp artwork temp files while preserving final webp files', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nora-tmp-cleanup-'));
    try {
      const staleTmp1 = path.join(tempDir, 'abcd1234.1.2.tmp.webp');
      const staleTmp2 = path.join(tempDir, 'abcd1234.1.2-optimized.tmp.webp');
      const finalFile = path.join(tempDir, 'abcd1234.webp');

      await Promise.all([
        fs.writeFile(staleTmp1, 'tmp1'),
        fs.writeFile(staleTmp2, 'tmp2'),
        fs.writeFile(finalFile, 'final')
      ]);

      const removedCount = await cleanupStaleArtworkTempFiles(tempDir);
      expect(removedCount).toBe(2);

      const remaining = await fs.readdir(tempDir);
      expect(remaining).toEqual(['abcd1234.webp']);
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });
});
