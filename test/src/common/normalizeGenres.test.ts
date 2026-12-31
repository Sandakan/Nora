import { normalizeGenres } from '@common/normalizeGenres';
import { describe, expect, test } from 'vitest';

describe('normalizeGenres', () => {
  test('returns valid pre-split genre arrays unchanged', () => {
    expect(normalizeGenres(['Rock', 'Pop'])).toEqual(['Rock', 'Pop']);
    expect(normalizeGenres(['Rock'])).toEqual(['Rock']);
    expect(normalizeGenres(['J-Pop', 'K-Pop'])).toEqual(['J-Pop', 'K-Pop']);
    expect(normalizeGenres(['80s Rock', '90s Pop'])).toEqual(['80s Rock', '90s Pop']);
  });

  test('splits comma-delimited genres into separate entries', () => {
    expect(normalizeGenres(['Japanese, Anime'])).toEqual(['Japanese', 'Anime']);
  });

  test('splits semicolon-delimited genres into separate entries', () => {
    expect(normalizeGenres(['Japanese; Anime'])).toEqual(['Japanese', 'Anime']);
  });

  test('splits mixed comma, semicolon, and separate genre entries', () => {
    expect(normalizeGenres(['Japanese, Anime; J-Pop', 'Rock'])).toEqual([
      'Japanese',
      'Anime',
      'J-Pop',
      'Rock'
    ]);
  });

  test('trims whitespace and filters empty or delimiter-only entries', () => {
    expect(normalizeGenres(['Japanese ,  Anime ;  J-Pop'])).toEqual(['Japanese', 'Anime', 'J-Pop']);
    expect(normalizeGenres([',,,', ' ; , ', '  '])).toEqual([]);
  });

  test('deduplicates case-insensitively while preserving first-seen casing and order', () => {
    expect(normalizeGenres(['Japanese, Anime', 'anime'])).toEqual(['Japanese', 'Anime']);
    expect(normalizeGenres(['Anime; Anime'])).toEqual(['Anime']);
    expect(normalizeGenres(['Rock', 'rock', 'ROCK'])).toEqual(['Rock']);
    expect(normalizeGenres(['J-Pop', 'Anime', 'J-Pop'])).toEqual(['J-Pop', 'Anime']);
  });

  test('preserves forward slashes and ampersands in compound genre names', () => {
    expect(normalizeGenres(['R&B/Soul', 'Hip-Hop/Rap', 'Drum & Bass'])).toEqual([
      'R&B/Soul',
      'Hip-Hop/Rap',
      'Drum & Bass'
    ]);
  });

  test('returns empty array for missing, empty, or non-array inputs', () => {
    expect(normalizeGenres(undefined)).toEqual([]);
    expect(normalizeGenres(null as unknown as string[])).toEqual([]);
    expect(normalizeGenres([])).toEqual([]);
    expect(normalizeGenres('Rock' as unknown as string[])).toEqual([]);
  });

  test('skips non-string elements safely at runtime', () => {
    expect(normalizeGenres(['Rock', null, undefined, 42, 'Pop'] as unknown as string[])).toEqual([
      'Rock',
      'Pop'
    ]);
  });

  test('handles large genre arrays', () => {
    const genres = Array.from({ length: 50 }, (_, i) => `Genre${i}`);
    expect(normalizeGenres(genres)).toEqual(genres);
  });
});
