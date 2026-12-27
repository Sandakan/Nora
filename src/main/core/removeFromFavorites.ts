import { updateSongReactions } from '@main/db/queries/songs';

import logger from '../logger';

const removeFromFavorites = async (
  songId: number
): Promise<{ success: boolean; message?: string }> => {
  logger.debug(`Requested to remove a song from the favorites.`, { songId });

  await updateSongReactions([songId], 'neutral');
  return { success: true };
};

export default removeFromFavorites;
