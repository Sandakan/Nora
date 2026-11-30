import path, { basename } from 'path';

import { eq, inArray } from 'drizzle-orm';

import {
  buildFolderTree,
  isPathInside,
  isSamePath,
  normalizeFolderPath
} from '../../fs/folderPathUtils';
import { db } from '../db';
import { musicFolders } from '../schema';

export type MusicFolderRow = typeof musicFolders.$inferSelect;

export const getAllFolders = async (trx: DB | DBTransaction = db): Promise<MusicFolderRow[]> => {
  return trx.select().from(musicFolders);
};

export const getRootFolders = async (trx: DB | DBTransaction = db): Promise<MusicFolderRow[]> => {
  return trx.select().from(musicFolders).where(eq(musicFolders.isRoot, true));
};

export const getFolderFromPath = async (
  folderPath: string,
  trx: DB | DBTransaction = db
): Promise<MusicFolderRow | undefined> => {
  const normalized = normalizeFolderPath(folderPath);
  const data = await trx.select().from(musicFolders).where(eq(musicFolders.path, normalized));

  return data.at(0);
};

export const upsertFolder = async (
  folderPath: string,
  isRoot = false,
  trx: DB | DBTransaction = db
): Promise<MusicFolderRow> => {
  const normalized = normalizeFolderPath(folderPath);
  const existing = await getFolderFromPath(normalized, trx);

  if (existing) {
    if (isRoot && !existing.isRoot) {
      const [updated] = await trx
        .update(musicFolders)
        .set({ isRoot: true })
        .where(eq(musicFolders.id, existing.id))
        .returning();
      return updated;
    }
    return existing;
  }

  const [inserted] = await trx
    .insert(musicFolders)
    .values({
      path: normalized,
      name: basename(normalized) || normalized,
      isRoot
    })
    .onConflictDoNothing()
    .returning();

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
  const allFolders = await trx.select().from(musicFolders);

  return buildFolderTree(allFolders, (folder) => ({
    path: folder.path,
    subFolders: []
  }));
};

export const getAllMusicFolders = async (trx: DB | DBTransaction = db): Promise<MusicFolder[]> => {
  const allFolders = await trx.query.musicFolders.findMany({
    with: {
      songs: {
        columns: { id: true }
      }
    }
  });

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

export const getBlacklistedFolders = async () => {
  const data = await db.query.musicFolders.findMany({
    where: { isBlacklisted: true }
  });

  return data;
};

export const getBlacklistedFolderPaths = async () => {
  const data = await db.query.musicFolders.findMany({
    columns: {
      path: true
    },
    where: { isBlacklisted: true }
  });

  return data.map((folder) => folder.path);
};

export const isFolderBlacklisted = async (folderId: number) => {
  const data = await db.query.musicFolders.findFirst({
    where: { id: folderId, isBlacklisted: true }
  });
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
