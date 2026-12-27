import { db } from '@db/db';
import { unparsableSongs } from '@db/schema';
import { asc, eq } from 'drizzle-orm';

export type UnparsableSongRecord = typeof unparsableSongs.$inferSelect;

export interface UpsertUnparsableSongInput {
  path: string;
  errorMessage: string;
  fileModifiedAt: Date;
}

export const getUnparsableSongs = async (options?: {
  includeDismissed?: boolean;
}): Promise<UnparsableSongRecord[]> => {
  const includeDismissed = options?.includeDismissed ?? false;
  if (includeDismissed) {
    return db.select().from(unparsableSongs).orderBy(asc(unparsableSongs.createdAt));
  }
  return db
    .select()
    .from(unparsableSongs)
    .where(eq(unparsableSongs.isDismissed, false))
    .orderBy(asc(unparsableSongs.createdAt));
};

export const getUnparsableSongByPath = async (
  filePath: string
): Promise<UnparsableSongRecord | undefined> => {
  const rows = await db
    .select()
    .from(unparsableSongs)
    .where(eq(unparsableSongs.path, filePath))
    .limit(1);
  return rows[0];
};

/**
 * Inserts or updates an unparsable song record. If the file's modification time changed since the
 * last recorded failure, `isDismissed` is reset to `false` so the user sees the new failure.
 */
export const upsertUnparsableSong = async (
  input: UpsertUnparsableSongInput
): Promise<UnparsableSongRecord> => {
  const existing = await getUnparsableSongByPath(input.path);
  const mtimeChanged =
    existing !== undefined &&
    Math.abs(existing.fileModifiedAt.getTime() - input.fileModifiedAt.getTime()) > 1000;

  if (existing) {
    const [updated] = await db
      .update(unparsableSongs)
      .set({
        errorMessage: input.errorMessage,
        fileModifiedAt: input.fileModifiedAt,
        ...(mtimeChanged ? { isDismissed: false } : {}),
        updatedAt: new Date()
      })
      .where(eq(unparsableSongs.id, existing.id))
      .returning();
    return updated;
  }

  const [inserted] = await db
    .insert(unparsableSongs)
    .values({
      path: input.path,
      errorMessage: input.errorMessage,
      fileModifiedAt: input.fileModifiedAt,
      isDismissed: false
    })
    .returning();
  return inserted;
};

export const removeUnparsableSongByPath = async (filePath: string): Promise<boolean> => {
  const deleted = await db
    .delete(unparsableSongs)
    .where(eq(unparsableSongs.path, filePath))
    .returning({ id: unparsableSongs.id });
  return deleted.length > 0;
};

export const dismissUnparsableSong = async (id: number): Promise<boolean> => {
  const updated = await db
    .update(unparsableSongs)
    .set({ isDismissed: true, updatedAt: new Date() })
    .where(eq(unparsableSongs.id, id))
    .returning({ id: unparsableSongs.id });
  return updated.length > 0;
};
