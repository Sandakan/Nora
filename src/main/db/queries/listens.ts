import { EmptyFilter, eq, sql, type Placeholder } from 'drizzle-orm';

import { db } from '../db';
import { createPreparedQuery } from '../prepared';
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

const buildAddSongPlayEvent = (
  client: DB | DBTransaction,
  songId: number | Placeholder,
  playbackPercentage: number | Placeholder,
  chosenByUser: boolean | Placeholder
) => client.insert(playEvents).values({ playbackPercentage, songId, chosenByUser });

const addSongPlayEventPrepared = createPreparedQuery((client) =>
  buildAddSongPlayEvent(
    client,
    sql.placeholder('songId'),
    sql.placeholder('playbackPercentage'),
    sql.placeholder('chosenByUser')
  ).prepare('listens_add_play_event')
);

export const addSongPlayEvent = (
  songId: number,
  playbackPercentage: number,
  chosenByUser = false,
  trx: DB | DBTransaction = db
) => {
  return trx === db
    ? addSongPlayEventPrepared().execute({ songId, playbackPercentage, chosenByUser })
    : buildAddSongPlayEvent(trx, songId, playbackPercentage, chosenByUser);
};

const buildAddSongSeekEvent = (
  client: DB | DBTransaction,
  songId: number | Placeholder,
  position: number | Placeholder
) => client.insert(seekEvents).values({ position, songId });

const addSongSeekEventPrepared = createPreparedQuery((client) =>
  buildAddSongSeekEvent(client, sql.placeholder('songId'), sql.placeholder('position')).prepare(
    'listens_add_seek_event'
  )
);

export const addSongSeekEvent = (
  songId: number,
  position: number,
  trx: DB | DBTransaction = db
) => {
  return trx === db
    ? addSongSeekEventPrepared().execute({ songId, position })
    : buildAddSongSeekEvent(trx, songId, position);
};

const buildAddSongSkipEvent = (
  client: DB | DBTransaction,
  songId: number | Placeholder,
  position: number | Placeholder
) => client.insert(skipEvents).values({ position, songId });

const addSongSkipEventPrepared = createPreparedQuery((client) =>
  buildAddSongSkipEvent(client, sql.placeholder('songId'), sql.placeholder('position')).prepare(
    'listens_add_skip_event'
  )
);

export const addSongSkipEvent = (
  songId: number,
  position: number,
  trx: DB | DBTransaction = db
) => {
  return trx === db
    ? addSongSkipEventPrepared().execute({ songId, position })
    : buildAddSongSkipEvent(trx, songId, position);
};

const buildDeleteSongPlayEvents = (client: DB | DBTransaction, songId: number | Placeholder) =>
  client.delete(playEvents).where(eq(playEvents.songId, songId));

const deleteSongPlayEventsPrepared = createPreparedQuery((client) =>
  buildDeleteSongPlayEvents(client, sql.placeholder('songId')).prepare('listens_delete_play_events')
);

export const deleteSongPlayEvents = (songId: number, trx: DB | DBTransaction = db) => {
  return trx === db
    ? deleteSongPlayEventsPrepared().execute({ songId })
    : buildDeleteSongPlayEvents(trx, songId);
};

const buildDeleteSongSeekEvents = (client: DB | DBTransaction, songId: number | Placeholder) =>
  client.delete(seekEvents).where(eq(seekEvents.songId, songId));

const deleteSongSeekEventsPrepared = createPreparedQuery((client) =>
  buildDeleteSongSeekEvents(client, sql.placeholder('songId')).prepare('listens_delete_seek_events')
);

export const deleteSongSeekEvents = (songId: number, trx: DB | DBTransaction = db) => {
  return trx === db
    ? deleteSongSeekEventsPrepared().execute({ songId })
    : buildDeleteSongSeekEvents(trx, songId);
};

const buildIncrementSongSkipCount = (client: DB | DBTransaction, songId: number | Placeholder) =>
  client
    .update(songs)
    .set({ skipCount: sql`${songs.skipCount} + 1` })
    .where(eq(songs.id, songId));

const incrementSongSkipCountPrepared = createPreparedQuery((client) =>
  buildIncrementSongSkipCount(client, sql.placeholder('songId')).prepare(
    'listens_increment_skip_count'
  )
);

export const incrementSongSkipCount = (songId: number, trx: DB | DBTransaction = db) => {
  return trx === db
    ? incrementSongSkipCountPrepared().execute({ songId })
    : buildIncrementSongSkipCount(trx, songId);
};

export const deleteSongSkipEvents = (songId: number) => {
  return db.transaction(async (tx) => {
    await tx.delete(skipEvents).where(eq(skipEvents.songId, songId));
    await tx.update(songs).set({ skipCount: 0 }).where(eq(songs.id, songId));
  });
};
