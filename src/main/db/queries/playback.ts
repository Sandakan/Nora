import { eq } from 'drizzle-orm';

import { db } from '../db';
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

export const getPlaybackPreferences = async (): Promise<PlaybackPreferencesRow> => {
  const existing = await db.query.playbackPreferences.findFirst();
  if (existing) return existing;

  const [inserted] = await db.insert(playbackPreferences).values({}).returning();
  return inserted;
};

export const updatePlaybackPreferences = async (patch: PlaybackPreferencesPatch): Promise<void> => {
  const existing = await db.query.playbackPreferences.findFirst({
    columns: { id: true }
  });

  if (existing) {
    await db
      .update(playbackPreferences)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(playbackPreferences.id, existing.id));
  } else {
    await db.insert(playbackPreferences).values({ ...patch });
  }
};

export const getPlaybackSession = async (): Promise<PlaybackSessionRow> => {
  const existing = await db.query.playbackSession.findFirst();
  if (existing) return existing;

  const [inserted] = await db.insert(playbackSession).values({}).returning();
  return inserted;
};

export const updatePlaybackSession = async (patch: PlaybackSessionPatch): Promise<void> => {
  const existing = await db.query.playbackSession.findFirst({
    columns: { id: true }
  });

  if (existing) {
    await db
      .update(playbackSession)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(playbackSession.id, existing.id));
  } else {
    await db.insert(playbackSession).values({ ...patch });
  }
};

export const getPlaybackQueue = async (): Promise<PlaybackQueueRow> => {
  const existing = await db.query.playbackQueue.findFirst();
  if (existing) return existing;

  const [inserted] = await db.insert(playbackQueue).values({ songIds: [] }).returning();
  return inserted;
};

export const updatePlaybackQueue = async (patch: PlaybackQueuePatch): Promise<void> => {
  const existing = await db.query.playbackQueue.findFirst({
    columns: { id: true }
  });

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
