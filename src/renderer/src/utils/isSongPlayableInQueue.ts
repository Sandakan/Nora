/**
 * Returns whether a song should be included when building bulk playback queues (e.g. Play All,
 * Shuffle All). Explicitly disliked or blacklisted songs are skipped in automatic bulk queues while
 * remaining manually playable.
 */
export const isSongPlayableInQueue = (song: {
  isBlacklisted?: boolean;
  reaction?: SongReaction;
}): boolean => !song.isBlacklisted && song.reaction !== 'disliked';
