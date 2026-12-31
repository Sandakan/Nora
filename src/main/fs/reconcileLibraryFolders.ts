import { checkpointDatabase, db } from '@main/db/db';
import {
  deleteFoldersByIds,
  getAllFolders,
  getRootFolders,
  type MusicFolderRow,
  upsertFoldersBatch
} from '@main/db/queries/folders';
import {
  getUnparsableSongs,
  removeUnparsableSongByPath,
  type UnparsableSongRecord
} from '@main/db/queries/unparsableSongs';
import { songs } from '@main/db/schema';

import removeMusicFolder from '../core/removeMusicFolder';
import logger from '../logger';
import { dataUpdateEvent } from '../main';
import { generatePalettes } from '../other/generatePalette';
import { ingestSongsWithWorkers } from '../parseSong/ingestSongsPipeline';
import reParseSong from '../parseSong/reParseSong';
import removeSongsFromLibrary from '../removeSongsFromLibrary';
import { dirExistsSync } from '../utils/dirExists';
import { isPathInside, isSamePath, toPathKey } from './folderPathUtils';
import { type AudioFileSnapshot, walkDirectoryAsync } from './walkDirectoryAsync';

const MTIME_TOLERANCE_MS = 1000;

export interface ReconcileLibraryOptions {
  abortSignal?: AbortSignal;
  forceRetryUnparsable?: boolean;
}

/**
 * Reconciles all configured root music folders against the database on startup in a single O(N)
 * pass: removes missing roots, syncs `music_folders`, deletes removed tracks, re-parses externally
 * modified tracks, and parses new tracks.
 */
export const reconcileLibraryFolders = async (
  abortSignalOrOptions?: AbortSignal | ReconcileLibraryOptions
): Promise<void> => {
  const abortSignal =
    abortSignalOrOptions && 'aborted' in abortSignalOrOptions
      ? abortSignalOrOptions
      : abortSignalOrOptions?.abortSignal;
  const forceRetryUnparsable =
    abortSignalOrOptions && !('aborted' in abortSignalOrOptions)
      ? (abortSignalOrOptions.forceRetryUnparsable ?? false)
      : false;

  const rootFolders = await getRootFolders();
  if (rootFolders.length === 0) {
    logger.debug('No root music folders configured; skipping startup reconciliation.');
    return;
  }

  const allFolders = await getAllFolders();
  const folderMap = new Map<string, MusicFolderRow>(
    allFolders.map((folder) => [toPathKey(folder.path), folder])
  );

  const existingSongs = await db
    .select({
      id: songs.id,
      path: songs.path,
      fileModifiedAt: songs.fileModifiedAt,
      folderId: songs.folderId
    })
    .from(songs);

  const songMap = new Map<string, (typeof existingSongs)[number]>(
    existingSongs.map((song) => [toPathKey(song.path), song])
  );

  const knownUnparsableSongs = await getUnparsableSongs({ includeDismissed: true });
  const unparsableMap = new Map<string, UnparsableSongRecord>(
    knownUnparsableSongs.map((entry) => [toPathKey(entry.path), entry])
  );

  let hasNewOrModifiedSongs = false;
  let hasLibraryChanges = false;

  for (const root of rootFolders) {
    if (abortSignal?.aborted) break;

    if (!dirExistsSync(root.path)) {
      logger.warn('Root music folder no longer exists on disk; removing from library.', {
        rootPath: root.path
      });
      await removeMusicFolder(root.path);
      continue;
    }

    const { directories, audioFiles } = await walkDirectoryAsync(root.path);

    // 1. Sync music_folders for this root
    const diskDirKeys = new Set(directories.map((dir) => toPathKey(dir)));
    const deletedFolderIds = allFolders
      .filter(
        (folder) => isPathInside(folder.path, root.path) && !diskDirKeys.has(toPathKey(folder.path))
      )
      .map((folder) => folder.id);

    if (deletedFolderIds.length > 0) {
      await deleteFoldersByIds(deletedFolderIds);
      for (const id of deletedFolderIds) {
        const entry = Array.from(folderMap.entries()).find(([, f]) => f.id === id);
        if (entry) folderMap.delete(entry[0]);
      }
    }

    const missingDirs = directories.filter((dir) => !folderMap.has(toPathKey(dir)));
    if (missingDirs.length > 0) {
      const upserted = await upsertFoldersBatch(
        missingDirs.map((dir) => ({ path: dir, isRoot: isSamePath(dir, root.path) }))
      );
      for (const row of upserted) {
        folderMap.set(toPathKey(row.path), row);
      }
    }

    // 2. Compute O(N) song diff under this root
    const deletedSongPaths: string[] = [];
    const modifiedSongPaths: string[] = [];
    const addedFiles: AudioFileSnapshot[] = [];

    for (const song of existingSongs) {
      if (!isPathInside(song.path, root.path)) continue;

      const key = toPathKey(song.path);
      const diskFile = audioFiles.get(key);

      if (!diskFile) {
        deletedSongPaths.push(song.path);
      } else if (Math.abs(diskFile.mtimeMs - song.fileModifiedAt.getTime()) > MTIME_TOLERANCE_MS) {
        modifiedSongPaths.push(diskFile.path);
      }
    }

    for (const [key, snapshot] of audioFiles) {
      if (!songMap.has(key)) {
        const knownUnparsable = unparsableMap.get(key);
        const isUnchangedUnparsable =
          knownUnparsable !== undefined &&
          Math.abs(snapshot.mtimeMs - knownUnparsable.fileModifiedAt.getTime()) <=
            MTIME_TOLERANCE_MS;

        if (!forceRetryUnparsable && isUnchangedUnparsable) {
          continue;
        }
        addedFiles.push(snapshot);
      }
    }

    // Clean up unparsable entries whose files no longer exist on disk under this root
    for (const entry of knownUnparsableSongs) {
      if (!isPathInside(entry.path, root.path)) continue;
      if (!audioFiles.has(toPathKey(entry.path))) {
        const removed = await removeUnparsableSongByPath(entry.path);
        if (removed) dataUpdateEvent('songs/unparsableSongs');
      }
    }

    logger.debug('Startup folder reconciliation diff computed.', {
      rootPath: root.path,
      addedCount: addedFiles.length,
      modifiedCount: modifiedSongPaths.length,
      deletedCount: deletedSongPaths.length
    });

    // 3. Apply changes in safe order (delete -> re-parse -> add)
    if (deletedSongPaths.length > 0) {
      try {
        await removeSongsFromLibrary(deletedSongPaths, abortSignal ?? new AbortController().signal);
        hasLibraryChanges = true;
      } catch (error) {
        logger.error('Failed to remove deleted songs during startup reconciliation.', {
          error,
          rootPath: root.path
        });
      }
    }

    for (const modPath of modifiedSongPaths) {
      if (abortSignal?.aborted) break;
      try {
        await reParseSong(modPath);
        hasNewOrModifiedSongs = true;
        hasLibraryChanges = true;
      } catch (error) {
        logger.error('Failed to re-parse modified song during startup reconciliation.', {
          error,
          songPath: modPath
        });
      }
    }

    if (addedFiles.length > 0 && !abortSignal?.aborted) {
      const summary = await ingestSongsWithWorkers(
        addedFiles.map((added) => ({
          songPath: added.path,
          folderId: folderMap.get(toPathKey(added.folderPath))?.id
        })),
        {
          abortSignal,
          emitProgress: false,
          noRendererMessages: true,
          scheduleFallbackPalettes: false
        }
      );
      if (summary.committed > 0) {
        hasLibraryChanges = true;
        if (summary.songsMissingPalette > 0) {
          hasNewOrModifiedSongs = true;
        }
      }
    }
  }

  if (hasLibraryChanges) {
    void checkpointDatabase();
  }

  if (hasNewOrModifiedSongs) {
    setTimeout(generatePalettes, 1500);
  }
};
