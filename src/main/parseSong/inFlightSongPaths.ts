const inFlightSongPaths = new Set<string>();

/**
 * Atomically reserves a song path before the first async step so overlapping ingestion calls and
 * legacy `tryToParseSong` invocations cannot concurrently parse and insert the same file.
 */
export const tryReserveSongPath = (songPath: string): boolean => {
  if (inFlightSongPaths.has(songPath)) return false;
  inFlightSongPaths.add(songPath);
  return true;
};

/**
 * Reserves all unreserved paths from `songPaths` synchronously and returns the subset reserved by
 * this caller (which the caller must release in a `finally` block).
 */
export const reserveSongPaths = (songPaths: readonly string[]): Set<string> => {
  const reserved = new Set<string>();
  for (const songPath of songPaths) {
    if (tryReserveSongPath(songPath)) {
      reserved.add(songPath);
    }
  }
  return reserved;
};

export const releaseSongPath = (songPath: string): void => {
  inFlightSongPaths.delete(songPath);
};

export const releaseSongPaths = (songPaths: Iterable<string>): void => {
  for (const songPath of songPaths) {
    inFlightSongPaths.delete(songPath);
  }
};
