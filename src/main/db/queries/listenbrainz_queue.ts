import { db } from '@main/db/db';
import { createPreparedQuery } from '@main/db/prepared';
import { listenBrainzQueue } from '@main/db/schema';
import logger from '@main/logger';
import { and, asc, count, eq, inArray, lt, ne, sql } from 'drizzle-orm';

export const MAX_QUEUE_SIZE = 5000;
export const MAX_QUEUE_RETRIES = 5;
const STUCK_SENDING_THRESHOLD_MS = 5 * 60 * 1000;

export type ListenBrainzQueueRow = typeof listenBrainzQueue.$inferSelect;
export type NewListenBrainzQueueRow = typeof listenBrainzQueue.$inferInsert;

export async function enqueueListenBrainzItem(
  item: Omit<NewListenBrainzQueueRow, 'id' | 'status' | 'retryCount' | 'createdAt' | 'updatedAt'>
): Promise<boolean> {
  return db.transaction(async (trx) => {
    const [{ total }] = await trx.select({ total: count() }).from(listenBrainzQueue);
    if (total >= MAX_QUEUE_SIZE) {
      logger.warn('ListenBrainz offline queue is full; dropping item.', {
        total,
        operationType: item.operationType
      });
      return false;
    }

    await trx.insert(listenBrainzQueue).values({
      ...item,
      status: 'pending',
      retryCount: 0
    });
    return true;
  });
}

async function claimPendingBatchByTypes(
  operationTypes: ('listen' | 'feedback_love' | 'feedback_unlove')[],
  limit: number
): Promise<ListenBrainzQueueRow[]> {
  return db.transaction(async (trx) => {
    const candidates = await trx
      .select()
      .from(listenBrainzQueue)
      .where(
        and(
          eq(listenBrainzQueue.status, 'pending'),
          inArray(listenBrainzQueue.operationType, operationTypes)
        )
      )
      .orderBy(asc(listenBrainzQueue.createdAt), asc(listenBrainzQueue.id))
      .limit(limit);

    if (candidates.length === 0) return [];

    const ids = candidates.map((c) => c.id);
    await trx
      .update(listenBrainzQueue)
      .set({ status: 'sending', updatedAt: new Date() })
      .where(inArray(listenBrainzQueue.id, ids));

    return candidates.map((c) => ({ ...c, status: 'sending' as const }));
  });
}

export async function claimPendingListenBatch(limit = 100): Promise<ListenBrainzQueueRow[]> {
  return claimPendingBatchByTypes(['listen'], limit);
}

export async function claimPendingFeedbackBatch(limit = 20): Promise<ListenBrainzQueueRow[]> {
  return claimPendingBatchByTypes(['feedback_love', 'feedback_unlove'], limit);
}

export async function markItemsSent(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  await db.delete(listenBrainzQueue).where(inArray(listenBrainzQueue.id, ids));
}

export async function markItemsFailed(ids: number[], errorMessage?: string): Promise<void> {
  if (ids.length === 0) return;
  const truncatedError = errorMessage ? errorMessage.slice(0, 500) : null;

  await db
    .update(listenBrainzQueue)
    .set({
      retryCount: sql`${listenBrainzQueue.retryCount} + 1`,
      status: sql`CASE WHEN ${listenBrainzQueue.retryCount} + 1 >= ${MAX_QUEUE_RETRIES} THEN 'failed'::listenbrainz_queue_status ELSE 'pending'::listenbrainz_queue_status END`,
      lastError: truncatedError,
      updatedAt: new Date()
    })
    .where(inArray(listenBrainzQueue.id, ids));
}

export async function markItemsPermanentFailed(ids: number[], errorMessage: string): Promise<void> {
  if (ids.length === 0) return;
  await db
    .update(listenBrainzQueue)
    .set({
      status: 'failed',
      lastError: errorMessage.slice(0, 500),
      updatedAt: new Date()
    })
    .where(inArray(listenBrainzQueue.id, ids));
}

const resetStuckSendingPrepared = createPreparedQuery((client) =>
  client
    .update(listenBrainzQueue)
    .set({ status: 'pending', updatedAt: sql.placeholder('updatedAt') })
    .where(
      and(
        eq(listenBrainzQueue.status, 'sending'),
        lt(listenBrainzQueue.updatedAt, sql.placeholder('cutoff'))
      )
    )
    .prepare('lb_queue_reset_stuck_sending')
);

const countPendingQueueItemsPrepared = createPreparedQuery((client) =>
  client
    .select({ total: count() })
    .from(listenBrainzQueue)
    .where(ne(listenBrainzQueue.status, 'failed'))
    .prepare('lb_queue_count_pending')
);

const countFailedQueueItemsPrepared = createPreparedQuery((client) =>
  client
    .select({ total: count() })
    .from(listenBrainzQueue)
    .where(eq(listenBrainzQueue.status, 'failed'))
    .prepare('lb_queue_count_failed')
);

export async function resetStuckSending(): Promise<void> {
  const now = new Date();
  const cutoff = new Date(now.getTime() - STUCK_SENDING_THRESHOLD_MS);
  await resetStuckSendingPrepared().execute({ updatedAt: now, cutoff });
}

export async function getQueueStats(): Promise<{ pending: number; failed: number }> {
  const [pendingRow] = await countPendingQueueItemsPrepared().execute();
  const [failedRow] = await countFailedQueueItemsPrepared().execute();

  return {
    pending: pendingRow?.total ?? 0,
    failed: failedRow?.total ?? 0
  };
}
