import path, { basename } from 'path';

import { eq, inArray, sql, type Placeholder } from 'drizzle-orm';

import {
  buildFolderTree,
  isPathInside,
  isSamePath,
  normalizeFolderPath
} from '../../fs/folderPathUtils';
import { db } from '../db';
import { createPreparedQuery } from '../prepared';
import { musicFolders } from '../schema';

export type MusicFolderRow = typeof musicFolders.$inferSelect;

const buildGetAllFolders = (client: DB | DBTransaction) => client.select().from(musicFolders);

const getAllFoldersPrepared = createPreparedQuery((client) =>
  buildGetAllFolders(client).prepare('folders_get_all')
);

export const getAllFolders = async (trx: DB | DBTransaction = db): Promise<MusicFolderRow[]> => {
  return trx === db ? getAllFoldersPrepared().execute() : buildGetAllFolders(trx);
};

const buildGetRootFolders = (client: DB | DBTransaction) =>
  client.select().from(musicFolders).where(eq(musicFolders.isRoot, true));

const getRootFoldersPrepared = createPreparedQuery((client) =>
  buildGetRootFolders(client).prepare('folders_get_root')
);

export const getRootFolders = async (trx: DB | DBTransaction = db): Promise<MusicFolderRow[]> => {
  return trx === db ? getRootFoldersPrepared().execute() : buildGetRootFolders(trx);
};

const buildGetFolderFromPath = (client: DB | DBTransaction, folderPath: string | Placeholder) =>
  client.select().from(musicFolders).where(eq(musicFolders.path, folderPath));

const getFolderFromPathPrepared = createPreparedQuery((client) =>
  buildGetFolderFromPath(client, sql.placeholder('path')).prepare('folders_get_from_path')
);

export const getFolderFromPath = async (
  folderPath: string,
  trx: DB | DBTransaction = db
): Promise<MusicFolderRow | undefined> => {
  const normalized = normalizeFolderPath(folderPath);
  const data =
    trx === db
      ? await getFolderFromPathPrepared().execute({ path: normalized })
      : await buildGetFolderFromPath(trx, normalized);

  return data.at(0);
};

const buildMarkFolderAsRoot = (
  client: DB | DBTransaction,
  id: number | Placeholder,
  updatedAt: Date | Placeholder
) =>
  client
    .update(musicFolders)
    .set({ isRoot: true, updatedAt })
    .where(eq(musicFolders.id, id))
    .returning();

const markFolderAsRootPrepared = createPreparedQuery((client) =>
  buildMarkFolderAsRoot(client, sql.placeholder('id'), sql.placeholder('updatedAt')).prepare(
    'folders_mark_as_root'
  )
);

const buildInsertFolderIgnoreConflict = (
  client: DB | DBTransaction,
  folderPath: string | Placeholder,
  name: string | Placeholder,
  isRoot: boolean | Placeholder
) =>
  client
    .insert(musicFolders)
    .values({
      path: folderPath,
      name,
      isRoot
    })
    .onConflictDoNothing()
    .returning();

const insertFolderIgnoreConflictPrepared = createPreparedQuery((client) =>
  buildInsertFolderIgnoreConflict(
    client,
    sql.placeholder('path'),
    sql.placeholder('name'),
    sql.placeholder('isRoot')
  ).prepare('folders_insert_ignore_conflict')
);

export const upsertFolder = async (
  folderPath: string,
  isRoot = false,
  trx: DB | DBTransaction = db
): Promise<MusicFolderRow> => {
  const normalized = normalizeFolderPath(folderPath);
  const existing = await getFolderFromPath(normalized, trx);

  if (existing) {
    if (isRoot && !existing.isRoot) {
      const updatedAt = new Date();
      const [updated] =
        trx === db
          ? await markFolderAsRootPrepared().execute({ id: existing.id, updatedAt })
          : await buildMarkFolderAsRoot(trx, existing.id, updatedAt);
      return updated;
    }
    return existing;
  }

  const name = basename(normalized) || normalized;
  const [inserted] =
    trx === db
      ? await insertFolderIgnoreConflictPrepared().execute({ path: normalized, name, isRoot })
      : await buildInsertFolderIgnoreConflict(trx, normalized, name, isRoot);

  if (inserted) return inserted;

  const fallback = await getFolderFromPath(normalized, trx);
  if (!fallback) {
    throw new Error(`Failed to upsert music folder: ${normalized}`);
  }
  return fallback;
};

export const upsertFoldersBatch = async (
  folders: Array<{ path: string; isRoot?: boolean }>,
  trx: DB | DBTransaction = db
): Promise<MusicFolderRow[]> => {
  if (folders.length === 0) return [];

  const deduped = new Map<string, { path: string; name: string; isRoot: boolean }>();
  for (const folder of folders) {
    const normalized = normalizeFolderPath(folder.path);
    const prev = deduped.get(normalized);
    deduped.set(normalized, {
      path: normalized,
      name: basename(normalized) || normalized,
      isRoot: Boolean(prev?.isRoot || folder.isRoot)
    });
  }

  const values = Array.from(deduped.values());
  const normalizedPaths = values.map((v) => v.path);

  await trx.insert(musicFolders).values(values).onConflictDoNothing();

  const rootPaths = values.filter((v) => v.isRoot).map((v) => v.path);
  if (rootPaths.length > 0) {
    await trx
      .update(musicFolders)
      .set({ isRoot: true })
      .where(inArray(musicFolders.path, rootPaths));
  }

  return trx.select().from(musicFolders).where(inArray(musicFolders.path, normalizedPaths));
};

/**
 * Ensures `folderPath` and all intermediate ancestor directories up to `rootFolderPath` exist in
 * `music_folders`, returning the row for `folderPath`.
 */
export const ensureFolderHierarchy = async (
  folderPath: string,
  rootFolderPath: string,
  trx: DB | DBTransaction = db
): Promise<MusicFolderRow> => {
  const normalizedTarget = normalizeFolderPath(folderPath);
  const normalizedRoot = normalizeFolderPath(rootFolderPath);

  const toEnsure: Array<{ path: string; isRoot: boolean }> = [];
  let current = normalizedTarget;

  while (true) {
    const isRoot = isSamePath(current, normalizedRoot);
    toEnsure.push({ path: current, isRoot });
    if (isRoot || !isPathInside(current, normalizedRoot)) break;

    const parent = normalizeFolderPath(path.dirname(current));
    if (parent === current) break;
    current = parent;
  }

  const rows = await upsertFoldersBatch(toEnsure, trx);
  const targetRow = rows.find((row) => isSamePath(row.path, normalizedTarget));
  if (!targetRow) {
    throw new Error(`Failed to resolve folder row after hierarchy upsert: ${normalizedTarget}`);
  }
  return targetRow;
};

export const deleteFoldersByIds = async (
  folderIds: number[],
  trx: DB | DBTransaction = db
): Promise<void> => {
  if (folderIds.length === 0) return;
  await trx.delete(musicFolders).where(inArray(musicFolders.id, folderIds));
};

export const getAllFolderStructures = async (
  trx: DB | DBTransaction = db
): Promise<FolderStructure[]> => {
  const allFolders = await getAllFolders(trx);

  return buildFolderTree(allFolders, (folder) => ({
    path: folder.path,
    subFolders: []
  }));
};

const buildGetAllMusicFolders = (client: DB | DBTransaction) =>
  client.query.musicFolders.findMany({
    with: {
      songs: {
        columns: { id: true }
      }
    }
  });

const getAllMusicFoldersPrepared = createPreparedQuery((client) =>
  buildGetAllMusicFolders(client).prepare('folders_get_all_with_songs')
);

export const getAllMusicFolders = async (trx: DB | DBTransaction = db): Promise<MusicFolder[]> => {
  const allFolders =
    trx === db ? await getAllMusicFoldersPrepared().execute() : await buildGetAllMusicFolders(trx);

  return buildFolderTree(allFolders, (folder) => ({
    path: folder.path,
    songIds: folder.songs.map((song) => song.id),
    isBlacklisted: folder.isBlacklisted,
    subFolders: []
  }));
};

export const getFoldersByIds = async (ids: number[], trx: DB | DBTransaction = db) => {
  const folders = await trx.query.musicFolders.findMany({
    where: { id: { in: ids } }
  });

  return folders;
};

export const getFoldersByPaths = async (paths: string[], trx: DB | DBTransaction = db) => {
  const folders = await trx.query.musicFolders.findMany({
    where: { path: { in: paths } }
  });

  return folders;
};

const getBlacklistedFoldersPrepared = createPreparedQuery((client) =>
  client.query.musicFolders
    .findMany({
      where: { isBlacklisted: true }
    })
    .prepare('folders_get_blacklisted')
);

export const getBlacklistedFolders = async () => {
  return getBlacklistedFoldersPrepared().execute();
};

const getBlacklistedFolderPathsPrepared = createPreparedQuery((client) =>
  client.query.musicFolders
    .findMany({
      columns: {
        path: true
      },
      where: { isBlacklisted: true }
    })
    .prepare('folders_get_blacklisted_paths')
);

export const getBlacklistedFolderPaths = async () => {
  const data = await getBlacklistedFolderPathsPrepared().execute();

  return data.map((folder) => folder.path);
};

const isFolderBlacklistedPrepared = createPreparedQuery((client) =>
  client.query.musicFolders
    .findFirst({
      where: { id: sql.placeholder('folderId'), isBlacklisted: true }
    })
    .prepare('folders_is_blacklisted')
);

export const isFolderBlacklisted = async (folderId: number) => {
  const data = await isFolderBlacklistedPrepared().execute({ folderId });
  return !!data;
};

export const addFoldersToBlacklist = async (folderIds: number[]) => {
  await db
    .update(musicFolders)
    .set({ isBlacklisted: true, isBlacklistedUpdatedAt: new Date() })
    .where(inArray(musicFolders.id, folderIds));
};

export const removeFoldersFromBlacklist = async (folderIds: number[]) => {
  await db
    .update(musicFolders)
    .set({ isBlacklisted: false, isBlacklistedUpdatedAt: new Date() })
    .where(inArray(musicFolders.id, folderIds));
};
