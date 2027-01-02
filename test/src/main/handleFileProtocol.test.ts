import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { handleFileProtocol } from '../../../src/main/handleFileProtocol';

vi.mock('../../../src/main/logger', () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    silly: vi.fn()
  }
}));

const toNoraUrl = (filePath: string) => {
  const normalized = filePath.replace(/\\/g, '/');
  return normalized.startsWith('/')
    ? `nora://localfiles${normalized}`
    : `nora://localfiles/${normalized}`;
};

describe('handleFileProtocol', () => {
  let tempDir: string;
  let sampleFile: string;

  beforeAll(() => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'nora-protocol-test-'));
    sampleFile = path.join(tempDir, 'sample.mp3');
    writeFileSync(sampleFile, '0123456789abcdef');
  });

  afterAll(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('returns 404 when the target file does not exist', async () => {
    const missingFile = path.join(tempDir, 'does-not-exist.mp3');
    const req = new Request(toNoraUrl(missingFile));
    const res = await handleFileProtocol(req);
    expect(res.status).toBe(404);
  });

  it('returns 206 with requested byte range for valid Range header', async () => {
    const req = new Request(toNoraUrl(sampleFile), {
      headers: { range: 'bytes=0-4' }
    });
    const res = await handleFileProtocol(req);

    expect(res.status).toBe(206);
    expect(res.headers.get('Content-Range')).toBe('bytes 0-4/16');
    expect(res.headers.get('Content-Length')).toBe('5');
    expect(await res.text()).toBe('01234');
  });

  it('returns 416 for out-of-bounds Range header', async () => {
    const req = new Request(toNoraUrl(sampleFile), {
      headers: { range: 'bytes=20-30' }
    });
    const res = await handleFileProtocol(req);

    expect(res.status).toBe(416);
    expect(res.headers.get('Content-Range')).toBe('bytes */16');
  });

  it('returns 416 for NaN / suffix / malformed Range headers instead of 500', async () => {
    for (const range of ['bytes=-5', 'bytes=abc-def']) {
      const req = new Request(toNoraUrl(sampleFile), {
        headers: { range }
      });
      const res = await handleFileProtocol(req);

      expect(res.status).toBe(416);
      expect(res.headers.get('Content-Range')).toBe('bytes */16');
    }
  });

  it('handles stream cancellation cleanly without throwing', async () => {
    const req = new Request(toNoraUrl(sampleFile), {
      headers: { range: 'bytes=0-15' }
    });
    const res = await handleFileProtocol(req);

    expect(res.status).toBe(206);
    await expect(res.body?.cancel()).resolves.toBeUndefined();
  });

  it('serves files with %, #, ?, and spaces via percent-encoded nora:// URLs', async () => {
    // `?` is disallowed in filenames on Windows NTFS, so omit it there while keeping full coverage on POSIX.
    const specialName =
      process.platform === 'win32' ? '100% Track #1 mix.mp3' : '100% Track #1? mix.mp3';
    const specialFile = path.join(tempDir, specialName);
    const content = 'special-audio-data';
    writeFileSync(specialFile, content);

    const encodedSegments = specialFile
      .replace(/\\/g, '/')
      .split('/')
      .filter(Boolean)
      .map((segment) => encodeURIComponent(segment).replace(/%3A/gi, ':'))
      .join('/');
    const req = new Request(`nora://localfiles/${encodedSegments}`, {
      headers: { range: `bytes=0-${content.length - 1}` }
    });
    const res = await handleFileProtocol(req);

    expect(res.status).toBe(206);
    expect(await res.text()).toBe(content);
  });

  it('falls back gracefully instead of returning 500 for unencoded literal % in URL', async () => {
    const unencodedFile = path.join(tempDir, '100%raw.mp3');
    writeFileSync(unencodedFile, 'raw-percent');

    const req = new Request(toNoraUrl(unencodedFile), {
      headers: { range: 'bytes=0-10' }
    });
    const res = await handleFileProtocol(req);

    expect(res.status).not.toBe(500);
    expect(res.status).toBe(206);
    expect(await res.text()).toBe('raw-percent');
  });
});
