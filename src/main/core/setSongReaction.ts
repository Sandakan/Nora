import { db } from '@main/db/db';
import { getSongReactions, updateSongReactions } from '@main/db/queries/songs';

import logger from '../logger';
import { dataUpdateEvent } from '../main';
import { sendReactionDataToListenBrainz } from '../other/listenBrainz/sendFeedback';

/**
 * Updates the 3-state reaction (`'liked' | 'neutral' | 'disliked'`) for one or more songs. When
 * `targetReaction` is omitted, toggles each song between `'liked'` and `'neutral'`.
 */
const setSongReaction = async (
  songIds: number[],
  targetReaction?: SongReaction
): Promise<SetSongReactionReturnValue> => {
  const result: SetSongReactionReturnValue = {
    liked: [],
    disliked: [],
    neutral: [],
    clearedLikes: [],
    clearedDislikes: []
  };

  if (songIds.length === 0) return result;

  const uniqueSongIds = [...new Set(songIds)];
  const currentStatuses = await getSongReactions(uniqueSongIds);

  logger.info(`Requested to update song reaction(s).`, {
    songIds: uniqueSongIds,
    targetReaction
  });

  await db.transaction(async (trx) => {
    if (targetReaction !== undefined) {
      const songsToUpdate = currentStatuses.filter((status) => status.reaction !== targetReaction);
      if (songsToUpdate.length === 0) return;

      const idsToUpdate = songsToUpdate.map((status) => status.id);
      await updateSongReactions(idsToUpdate, targetReaction, trx);

      result[targetReaction].push(...idsToUpdate);
      for (const status of songsToUpdate) {
        if (status.reaction === 'liked') result.clearedLikes.push(status.id);
        else if (status.reaction === 'disliked') result.clearedDislikes.push(status.id);
      }
      return;
    }

    // Bulk toggle favorite mode: liked -> neutral, neutral/disliked -> liked
    const toNeutral = currentStatuses.filter((status) => status.reaction === 'liked');
    const toLiked = currentStatuses.filter((status) => status.reaction !== 'liked');

    if (toNeutral.length > 0) {
      const neutralIds = toNeutral.map((status) => status.id);
      await updateSongReactions(neutralIds, 'neutral', trx);
      result.neutral.push(...neutralIds);
      result.clearedLikes.push(...neutralIds);
    }

    if (toLiked.length > 0) {
      const likedIds = toLiked.map((status) => status.id);
      await updateSongReactions(likedIds, 'liked', trx);
      result.liked.push(...likedIds);
      for (const status of toLiked) {
        if (status.reaction === 'disliked') result.clearedDislikes.push(status.id);
      }
    }
  });

  const likeChangedIds = [...new Set([...result.liked, ...result.clearedLikes])];
  if (likeChangedIds.length > 0) {
    dataUpdateEvent('songs/likes', likeChangedIds);
  }

  const dislikeChangedIds = [...new Set([...result.disliked, ...result.clearedDislikes])];
  if (dislikeChangedIds.length > 0) {
    dataUpdateEvent('songs/dislikes', dislikeChangedIds);
  }

  void sendReactionDataToListenBrainz(result).catch((error) => {
    logger.debug('Failed to sync song reactions to ListenBrainz', { error });
  });

  return result;
};

export default setSongReaction;
