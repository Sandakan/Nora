import os from 'os';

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

import { computeArtworkHash } from '@main/other/artworks';

describe('artworkDeduplication', () => {
  it('produces deterministic 16-char hex hashes for identical image bytes', () => {
    const imgA = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
    const imgB = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
    const imgC = Buffer.from([1, 2, 3, 4, 5, 6, 7, 9]);

    const hashA = computeArtworkHash(imgA);
    const hashB = computeArtworkHash(imgB);
    const hashC = computeArtworkHash(imgC);

    expect(hashA).toMatch(/^[0-9a-f]{16}$/);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashC);
  });
});
