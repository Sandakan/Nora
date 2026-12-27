import { beforeEach, describe, expect, test, vi } from 'vitest';

const { mockReadFile, mockSharpInstance, mockSharp } = vi.hoisted(() => {
  const instance = {
    png: vi.fn(),
    toBuffer: vi.fn()
  };
  instance.png.mockReturnValue(instance);
  return {
    mockReadFile: vi.fn(),
    mockSharpInstance: instance,
    mockSharp: vi.fn(() => instance)
  };
});

vi.mock('fs/promises', () => ({
  default: {
    readFile: mockReadFile
  }
}));

vi.mock('sharp', () => ({
  default: mockSharp
}));

vi.mock(
  '../../../../src/renderer/src/assets/images/webp/song_cover_default.webp?asset&asarUnpack',
  () => ({
    default: '/defaults/song.webp'
  })
);

vi.mock('../../../../src/main/filesystem', () => ({
  DEFAULT_ARTWORK_SAVE_LOCATION: '/cache/song_covers'
}));

vi.mock('../../../../src/main/logger', () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn()
  }
}));

import { generateCoverBuffer } from '../../../../src/main/parseSong/generateCoverBuffer';

describe('generateCoverBuffer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSharpInstance.png.mockReturnValue(mockSharpInstance);
  });

  test('reads webp file via fs.readFile and passes a Buffer to sharp instead of file path', async () => {
    const rawWebp = Buffer.from([10, 20, 30]);
    const convertedPng = Buffer.from([40, 50, 60]);
    mockReadFile.mockResolvedValue(rawWebp);
    mockSharpInstance.toBuffer.mockResolvedValue(convertedPng);

    const result = await generateCoverBuffer('cover-optimized.webp');

    expect(mockReadFile).toHaveBeenCalledWith(expect.stringContaining('cover-optimized.webp'));
    expect(mockSharp).toHaveBeenCalledWith(rawWebp);
    expect(result).toBe(convertedPng);
  });
});
