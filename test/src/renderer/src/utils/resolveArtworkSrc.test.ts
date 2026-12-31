import { describe, expect, it } from 'vitest';

import resolveArtworkSrc from '../../../../../src/renderer/src/utils/resolveArtworkSrc';

const FALLBACK = '/assets/default.webp';

describe('resolveArtworkSrc', () => {
  it('returns fallback when artworkPath is undefined or empty', () => {
    expect(resolveArtworkSrc(undefined, FALLBACK)).toBe(FALLBACK);
    expect(resolveArtworkSrc('', FALLBACK)).toBe(FALLBACK);
  });

  it('returns http and https URLs unchanged', () => {
    expect(resolveArtworkSrc('https://example.com/cover.jpg', FALLBACK)).toBe(
      'https://example.com/cover.jpg'
    );
    expect(resolveArtworkSrc('http://example.com/cover.jpg', FALLBACK)).toBe(
      'http://example.com/cover.jpg'
    );
  });

  it('does not double-prefix paths that already use nora://localfiles/', () => {
    const prefixed = 'nora://localfiles/C:/Users/test/song_covers/123.webp?ts=1798716994428';
    expect(resolveArtworkSrc(prefixed, FALLBACK)).toBe(prefixed);

    const singleSlash = 'nora:/localfiles/C:/Users/test/song_covers/123.webp?ts=1798716994428';
    expect(resolveArtworkSrc(singleSlash, FALLBACK)).toBe(singleSlash);
  });

  it('prepends nora://localfiles/ to raw local file paths', () => {
    const rawWindows = 'C:\\Users\\test\\cover.png';
    expect(resolveArtworkSrc(rawWindows, FALLBACK)).toBe(`nora://localfiles/${rawWindows}`);

    const rawPosix = '/home/test/cover.png';
    expect(resolveArtworkSrc(rawPosix, FALLBACK)).toBe(`nora://localfiles/${rawPosix}`);
  });
});
