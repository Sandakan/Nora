import { createPreparedQuery } from '@db/prepared';
import { unparsableSongs } from '@db/schema';
import { asc, eq, sql } from 'drizzle-orm';

export type UnparsableSongRecord = typeof unparsableSongs.$inferSelect;

export interface UpsertUnparsableSongInput {
  path: string;
  errorMessage: string;
  fileModifiedAt: Date;
}

const getAllUnparsableSongsPrepared = createPreparedQuery((client) =>
  client
    .select()
    .from(unparsableSongs)
    .orderBy(asc(unparsableSongs.createdAt))
    .prepare('unparsable_get_all')
);

const getActiveUnparsableSongsPrepared = createPreparedQuery((client) =>
  client
    .select()
    .from(unparsableSongs)
    .where(eq(unparsableSongs.isDismissed, false))
    .orderBy(asc(unparsableSongs.createdAt))
    .prepare('unparsable_get_active')
);

export const getUnparsableSongs = async (options?: {
  includeDismissed?: boolean;
}): Promise<UnparsableSongRecord[]> => {
  const includeDismissed = options?.includeDismissed ?? false;
  return includeDismissed
    ? getAllUnparsableSongsPrepared().execute()
    : getActiveUnparsableSongsPrepared().execute();
};

const getUnparsableSongByPathPrepared = createPreparedQuery((client) =>
  client
    .select()
    .from(unparsableSongs)
    .where(eq(unparsableSongs.path, sql.placeholder('path')))
    .limit(1)
    .prepare('unparsable_get_by_path')
);

export const getUnparsableSongByPath = async (
  filePath: string
): Promise<UnparsableSongRecord | undefined> => {
  const rows = await getUnparsableSongByPathPrepared().execute({ path: filePath });
  return rows[0];
};

const updateUnparsableSongResetDismissalPrepared = createPreparedQuery((client) =>
  client
    .update(unparsableSongs)
    .set({
      errorMessage: sql.placeholder('errorMessage'),
      fileModifiedAt: sql.placeholder('fileModifiedAt'),
      isDismissed: false,
      updatedAt: sql.placeholder('updatedAt')
    })
    .where(eq(unparsableSongs.id, sql.placeholder('id')))
    .returning()
    .prepare('unparsable_update_reset_dismissal')
);

const updateUnparsableSongPreserveDismissalPrepared = createPreparedQuery((client) =>
  client
    .update(unparsableSongs)
    .set({
      errorMessage: sql.placeholder('errorMessage'),
      fileModifiedAt: sql.placeholder('fileModifiedAt'),
      updatedAt: sql.placeholder('updatedAt')
    })
    .where(eq(unparsableSongs.id, sql.placeholder('id')))
    .returning()
    .prepare('unparsable_update_preserve_dismissal')
);

const insertUnparsableSongPrepared = createPreparedQuery((client) =>
  client
    .insert(unparsableSongs)
    .values({
      path: sql.placeholder('path'),
      errorMessage: sql.placeholder('errorMessage'),
      fileModifiedAt: sql.placeholder('fileModifiedAt'),
      isDismissed: false
    })
    .returning()
    .prepare('unparsable_insert')
);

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
    const params = {
      errorMessage: input.errorMessage,
      fileModifiedAt: input.fileModifiedAt,
      updatedAt: new Date(),
      id: existing.id
    };
    const [updated] = mtimeChanged
      ? await updateUnparsableSongResetDismissalPrepared().execute(params)
      : await updateUnparsableSongPreserveDismissalPrepared().execute(params);
    return updated;
  }

  const [inserted] = await insertUnparsableSongPrepared().execute({
    path: input.path,
    errorMessage: input.errorMessage,
    fileModifiedAt: input.fileModifiedAt
  });
  return inserted;
};

const removeUnparsableSongByPathPrepared = createPreparedQuery((client) =>
  client
    .delete(unparsableSongs)
    .where(eq(unparsableSongs.path, sql.placeholder('path')))
    .returning({ id: unparsableSongs.id })
    .prepare('unparsable_remove_by_path')
);

export const removeUnparsableSongByPath = async (filePath: string): Promise<boolean> => {
  const deleted = await removeUnparsableSongByPathPrepared().execute({ path: filePath });
  return deleted.length > 0;
};

const dismissUnparsableSongPrepared = createPreparedQuery((client) =>
  client
    .update(unparsableSongs)
    .set({ isDismissed: true, updatedAt: sql.placeholder('updatedAt') })
    .where(eq(unparsableSongs.id, sql.placeholder('id')))
    .returning({ id: unparsableSongs.id })
    .prepare('unparsable_dismiss')
);

export const dismissUnparsableSong = async (id: number): Promise<boolean> => {
  const updated = await dismissUnparsableSongPrepared().execute({ updatedAt: new Date(), id });
  return updated.length > 0;
};
