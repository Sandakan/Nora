import { EmptyFilter, eq, sql } from 'drizzle-orm';

import { db } from '../db';
import { playEvents, seekEvents, skipEvents, songs } from '../schema';

export type GetAllSongListeningDataReturnType = Awaited<ReturnType<typeof getAllSongListeningData>>;
export const getAllSongListeningData = async (songIds?: number[], trx: DB | DBTransaction = db) => {
  const data = await trx.query.songs.findMany({
    where: Array.isArray(songIds) && songIds.length > 0 ? { id: { in: songIds } } : EmptyFilter,
    columns: {
      id: true
    },
    extras: {
      songId: (t, { sql }) => sql<number>`${t.id}`
    },
    with: {
      playEvents: {
        columns: { songId: false },
        orderBy: { createdAt: 'desc' }
      },
      seekEvents: {
        columns: { songId: false },
        orderBy: { createdAt: 'desc' }
      },
      skipEvents: {
        columns: { songId: false },
        orderBy: { createdAt: 'desc' }
      }
    }
  });

  return data;
};

export const addSongPlayEvent = (
  songId: number,
  playbackPercentage: number,
  chosenByUser = false,
  trx: DB | DBTransaction = db
) => {
  return trx.insert(playEvents).values({ playbackPercentage, songId, chosenByUser });
};

export const addSongSeekEvent = (
  songId: number,
  position: number,
  trx: DB | DBTransaction = db
) => {
  return trx.insert(seekEvents).values({ position, songId });
};

export const addSongSkipEvent = (
  songId: number,
  position: number,
  trx: DB | DBTransaction = db
) => {
  return trx.insert(skipEvents).values({ position, songId });
};

export const deleteSongPlayEvents = (songId: number, trx: DB | DBTransaction = db) => {
  return trx.delete(playEvents).where(eq(playEvents.songId, songId));
};

export const deleteSongSeekEvents = (songId: number, trx: DB | DBTransaction = db) => {
  return trx.delete(seekEvents).where(eq(seekEvents.songId, songId));
};

export const incrementSongSkipCount = (songId: number, trx: DB | DBTransaction = db) => {
  return trx
    .update(songs)
    .set({ skipCount: sql`${songs.skipCount} + 1` })
    .where(eq(songs.id, songId));
};

export const deleteSongSkipEvents = (songId: number) => {
  return db.transaction(async (tx) => {
    await tx.delete(skipEvents).where(eq(skipEvents.songId, songId));
    await tx.update(songs).set({ skipCount: 0 }).where(eq(songs.id, songId));
  });
};
