const GENRE_SEPARATOR_REGEX = /[,;]/;

export const normalizeGenres = (genres?: string[]): string[] => {
  if (!Array.isArray(genres) || genres.length === 0) return [];

  const normalized: string[] = [];
  const seen = new Set<string>();

  for (const genre of genres) {
    if (typeof genre !== 'string') continue;

    const parts = genre
      .split(GENRE_SEPARATOR_REGEX)
      .map((part) => part.trim())
      .filter((part) => part.length > 0);

    for (const part of parts) {
      // Case-insensitive deduplication preserves first-seen order and prevents
      // duplicate genre links from violating the genres_songs composite key.
      const key = part.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      normalized.push(part);
    }
  }

  return normalized;
};
