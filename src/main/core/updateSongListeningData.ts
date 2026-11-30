import { db } from '@main/db/db';
import {
  addSongPlayEvent,
  addSongSeekEvent,
  addSongSkipEvent,
  incrementSongSkipCount
} from '@main/db/queries/listens';

import logger from '../logger';
import { dataUpdateEvent } from '../main';

const updateSongListeningData = async (
  songId: number,
  dataType: ListeningDataEvents,
  value: number,
  chosenByUser = false
) => {
  try {
    logger.debug(`Requested to update listening data.`, {
      songId,
      dataType,
      value,
      chosenByUser
    });

    if (dataType === 'LISTEN' && typeof value === 'number') {
      const percentage = Number(value.toFixed(3));
      await addSongPlayEvent(songId, percentage, chosenByUser);

      // Trigger Last.fm enrichment asynchronously on play
      import('../recommendations/lastFmEnricher')
        .then(({ enrichSongOnPlayOrFavorite }) => enrichSongOnPlayOrFavorite(songId))
        .catch(() => {});
    } else if (dataType === 'SKIP' && typeof value === 'number') {
      await db.transaction(async (trx) => {
        await addSongSkipEvent(songId, value, trx);
        await incrementSongSkipCount(songId, trx);
      });
    } else if (dataType === 'SEEK' && typeof value === 'number')
      await addSongSeekEvent(songId, value);
    else {
      logger.error(`Requested to update song listening data with unknown data type`, { dataType });
      throw new Error(
        `Requested to update song listening data with unknown data type of ${dataType}.`
      );
    }

    dataUpdateEvent(
      dataType === 'LISTEN'
        ? 'songs/listeningData/listens'
        : dataType === 'SKIP'
          ? 'songs/listeningData/skips'
          : 'songs/listeningData/inNoOfPlaylists',
      [songId]
    );
  } catch (error) {
    logger.error(`Failed to update song listening data`, { songId, dataType, value, error });
  }
};

export default updateSongListeningData;
