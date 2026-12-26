import { db } from '@db/db';
import { createPreparedQuery } from '@db/prepared';
import { songs } from '@db/schema';
import { eq, inArray } from 'drizzle-orm';

export const addSongsToBlacklist = async (songIs: number[], trx: DB | DBTransaction = db) => {
  const result = await trx
    .update(songs)
    .set({ isBlacklisted: true, isBlacklistedUpdatedAt: new Date() })
    .where(inArray(songs.id, songIs));

  return result;
};

export const restoreSongsFromBlacklist = async (
  songIds: number[],
  trx: DB | DBTransaction = db
) => {
  const result = await trx
    .update(songs)
    .set({ isBlacklisted: false, isBlacklistedUpdatedAt: new Date() })
    .where(inArray(songs.id, songIds));

  return result;
};

const buildGetBlacklistedSongIds = (client: DB | DBTransaction) =>
  client.select({ id: songs.id }).from(songs).where(eq(songs.isBlacklisted, true));

const getBlacklistedSongIdsPrepared = createPreparedQuery((client) =>
  buildGetBlacklistedSongIds(client).prepare('blacklist_get_song_ids')
);

export const getBlacklistedSongIds = async (trx: DB | DBTransaction = db) => {
  const result =
    trx === db
      ? await getBlacklistedSongIdsPrepared().execute()
      : await buildGetBlacklistedSongIds(trx);
  return result.map((row) => row.id);
};
