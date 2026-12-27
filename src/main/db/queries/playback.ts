import { eq } from 'drizzle-orm';

import { db } from '../db';
import { createPreparedQuery } from '../prepared';
import { playbackPreferences, playbackQueue, playbackSession } from '../schema';

export type PlaybackPreferencesRow = typeof playbackPreferences.$inferSelect;
export type PlaybackPreferencesPatch = Partial<
  Omit<typeof playbackPreferences.$inferInsert, 'id' | 'updatedAt'>
>;

export type PlaybackSessionRow = typeof playbackSession.$inferSelect;
export type PlaybackSessionPatch = Partial<
  Omit<typeof playbackSession.$inferInsert, 'id' | 'updatedAt'>
>;

export type PlaybackQueueRow = typeof playbackQueue.$inferSelect;
export type PlaybackQueuePatch = Partial<
  Omit<typeof playbackQueue.$inferInsert, 'id' | 'updatedAt'>
>;

const getPlaybackPreferencesPrepared = createPreparedQuery((client) =>
  client.query.playbackPreferences.findFirst().prepare('playback_get_preferences')
);
const insertDefaultPlaybackPreferencesPrepared = createPreparedQuery((client) =>
  client
    .insert(playbackPreferences)
    .values({})
    .returning()
    .prepare('playback_insert_default_preferences')
);
const getPlaybackPreferencesIdPrepared = createPreparedQuery((client) =>
  client.query.playbackPreferences
    .findFirst({ columns: { id: true } })
    .prepare('playback_get_preferences_id')
);

export const getPlaybackPreferences = async (): Promise<PlaybackPreferencesRow> => {
  const existing = await getPlaybackPreferencesPrepared().execute();
  if (existing) return existing;

  const [inserted] = await insertDefaultPlaybackPreferencesPrepared().execute();
  return inserted;
};

export const updatePlaybackPreferences = async (patch: PlaybackPreferencesPatch): Promise<void> => {
  const existing = await getPlaybackPreferencesIdPrepared().execute();

  if (existing) {
    await db
      .update(playbackPreferences)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(playbackPreferences.id, existing.id));
  } else {
    await db.insert(playbackPreferences).values({ ...patch });
  }
};

const getPlaybackSessionPrepared = createPreparedQuery((client) =>
  client.query.playbackSession.findFirst().prepare('playback_get_session')
);
const insertDefaultPlaybackSessionPrepared = createPreparedQuery((client) =>
  client.insert(playbackSession).values({}).returning().prepare('playback_insert_default_session')
);
const getPlaybackSessionIdPrepared = createPreparedQuery((client) =>
  client.query.playbackSession
    .findFirst({ columns: { id: true } })
    .prepare('playback_get_session_id')
);

export const getPlaybackSession = async (): Promise<PlaybackSessionRow> => {
  const existing = await getPlaybackSessionPrepared().execute();
  if (existing) return existing;

  const [inserted] = await insertDefaultPlaybackSessionPrepared().execute();
  return inserted;
};

export const updatePlaybackSession = async (patch: PlaybackSessionPatch): Promise<void> => {
  const existing = await getPlaybackSessionIdPrepared().execute();

  if (existing) {
    await db
      .update(playbackSession)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(playbackSession.id, existing.id));
  } else {
    await db.insert(playbackSession).values({ ...patch });
  }
};

const getPlaybackQueuePrepared = createPreparedQuery((client) =>
  client.query.playbackQueue.findFirst().prepare('playback_get_queue')
);
const insertDefaultPlaybackQueuePrepared = createPreparedQuery((client) =>
  client
    .insert(playbackQueue)
    .values({ songIds: [] })
    .returning()
    .prepare('playback_insert_default_queue')
);
const getPlaybackQueueIdPrepared = createPreparedQuery((client) =>
  client.query.playbackQueue.findFirst({ columns: { id: true } }).prepare('playback_get_queue_id')
);

export const getPlaybackQueue = async (): Promise<PlaybackQueueRow> => {
  const existing = await getPlaybackQueuePrepared().execute();
  if (existing) return existing;

  const [inserted] = await insertDefaultPlaybackQueuePrepared().execute();
  return inserted;
};

export const updatePlaybackQueue = async (patch: PlaybackQueuePatch): Promise<void> => {
  const existing = await getPlaybackQueueIdPrepared().execute();

  if (existing) {
    await db
      .update(playbackQueue)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(playbackQueue.id, existing.id));
  } else {
    await db.insert(playbackQueue).values({ songIds: [], ...patch });
  }
};

export const clearPlaybackSessionAndQueue = async (): Promise<void> => {
  await db.transaction(async (trx) => {
    const session = await trx.query.playbackSession.findFirst({ columns: { id: true } });
    if (session) {
      await trx
        .update(playbackSession)
        .set({ currentSongId: null, stoppedPosition: 0, updatedAt: new Date() })
        .where(eq(playbackSession.id, session.id));
    }

    const queue = await trx.query.playbackQueue.findFirst({ columns: { id: true } });
    if (queue) {
      await trx
        .update(playbackQueue)
        .set({
          position: 0,
          songIds: [],
          queueBeforeShuffle: null,
          metadata: null,
          updatedAt: new Date()
        })
        .where(eq(playbackQueue.id, queue.id));
    }
  });
};
