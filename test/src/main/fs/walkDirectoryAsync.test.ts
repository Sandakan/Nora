import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import { afterEach, describe, expect, test, vi } from 'vitest';

vi.mock('../../../../src/main/logger', () => ({
  default: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

import { toPathKey } from '../../../../src/main/fs/folderPathUtils';
import { walkDirectoryAsync } from '../../../../src/main/fs/walkDirectoryAsync';

describe('walkDirectoryAsync', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
    tempDirs.length = 0;
  });

  test('walks nested folders, empty folders, and mixed-case audio extensions', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nora-walk-'));
    tempDirs.push(root);

    const emptyDir = path.join(root, 'EmptyFolder');
    const artistDir = path.join(root, 'R.E.M.');
    const albumDir = path.join(artistDir, 'Automatic');

    await fs.mkdir(emptyDir, { recursive: true });
    await fs.mkdir(albumDir, { recursive: true });

    const mp3Upper = path.join(root, 'TRACK.MP3');
    const flacNested = path.join(albumDir, '01 - Drive.FLAC');
    const coverJpg = path.join(albumDir, 'cover.jpg');

    await fs.writeFile(mp3Upper, 'fake-mp3');
    await fs.writeFile(flacNested, 'fake-flac');
    await fs.writeFile(coverJpg, 'fake-img');

    const result = await walkDirectoryAsync(root);

    const dirKeys = new Set(result.directories.map(toPathKey));
    expect(dirKeys.has(toPathKey(root))).toBe(true);
    expect(dirKeys.has(toPathKey(emptyDir))).toBe(true);
    expect(dirKeys.has(toPathKey(artistDir))).toBe(true);
    expect(dirKeys.has(toPathKey(albumDir))).toBe(true);

    expect(result.audioFiles.size).toBe(2);
    expect(result.audioFiles.has(toPathKey(mp3Upper))).toBe(true);
    expect(result.audioFiles.has(toPathKey(flacNested))).toBe(true);
    expect(result.audioFiles.has(toPathKey(coverJpg))).toBe(false);
    expect(result.audioFiles.get(toPathKey(flacNested))?.folderPath).toBe(albumDir);
  });
});
