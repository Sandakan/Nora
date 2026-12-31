import path from 'path';

import { ensureFolderHierarchy, getFolderFromPath, getRootFolders } from '@main/db/queries/folders';
import chokidar, { type FSWatcher } from 'chokidar';

import removeMusicFolder from '../core/removeMusicFolder';
import logger from '../logger';
import { sendMessageToRenderer } from '../main';
import { tryToParseSong } from '../parseSong/parseSong';
import reParseSong from '../parseSong/reParseSong';
import removeSongsFromLibrary from '../removeSongsFromLibrary';
import { isMetadataUpdatesPending } from '../updateSong/updateSongId3Tags';
import { isSupportedMusicFile, normalizeFolderPath, toPathKey } from './folderPathUtils';

const rootWatchers = new Map<string, FSWatcher>();
const pendingTimers = new Map<string, NodeJS.Timeout>();
let watcherAbortController = new AbortController();

const DEBOUNCE_DELAY_MS = 250;

const scheduleDebounced = (
  key: string,
  task: () => Promise<void>,
  delayMs = DEBOUNCE_DELAY_MS
): void => {
  const existing = pendingTimers.get(key);
  if (existing) clearTimeout(existing);

  const timer = setTimeout(() => {
    pendingTimers.delete(key);
    void task().catch((error) => {
      logger.error('Unhandled error in folder watcher task.', { error, key });
    });
  }, delayMs);

  pendingTimers.set(key, timer);
};

/**
 * Starts a single recursive `chokidar` watcher on a configured root music folder. Automatically
 * handles newly created nested folders, added/modified/deleted tracks, and deleted subdirectories.
 */
export const startWatchingRoot = (rootPath: string): void => {
  const normalizedRoot = normalizeFolderPath(rootPath);
  const rootKey = toPathKey(normalizedRoot);

  if (rootWatchers.has(rootKey)) {
    return;
  }

  const watcher = chokidar.watch(normalizedRoot, {
    ignoreInitial: true,
    persistent: true,
    awaitWriteFinish: {
      stabilityThreshold: 1000,
      pollInterval: 200
    }
  });

  watcher.on('add', (rawFilePath) => {
    const filePath = normalizeFolderPath(rawFilePath);
    if (!isSupportedMusicFile(filePath)) return;

    scheduleDebounced(
      `add:${toPathKey(filePath)}`,
      async () => {
        const folder = await ensureFolderHierarchy(path.dirname(filePath), normalizedRoot);
        await tryToParseSong(
          filePath,
          folder.id,
          false,
          true,
          false,
          watcherAbortController.signal
        );
      },
      50
    );
  });

  watcher.on('change', (rawFilePath) => {
    const filePath = normalizeFolderPath(rawFilePath);
    if (!isSupportedMusicFile(filePath)) return;
    if (isMetadataUpdatesPending(filePath)) return;

    scheduleDebounced(`change:${toPathKey(filePath)}`, async () => {
      if (isMetadataUpdatesPending(filePath)) return;
      await reParseSong(filePath);
    });
  });

  watcher.on('unlink', (rawFilePath) => {
    const filePath = normalizeFolderPath(rawFilePath);
    if (!isSupportedMusicFile(filePath)) return;

    scheduleDebounced(`unlink:${toPathKey(filePath)}`, async () => {
      await removeSongsFromLibrary([filePath], watcherAbortController.signal);
      sendMessageToRenderer({
        messageCode: 'SONG_DELETED',
        data: { name: path.basename(filePath) }
      });
    });
  });

  watcher.on('unlinkDir', (rawDirPath) => {
    const dirPath = normalizeFolderPath(rawDirPath);
    scheduleDebounced(`unlinkDir:${toPathKey(dirPath)}`, async () => {
      const existing = await getFolderFromPath(dirPath);
      if (existing) {
        await removeMusicFolder(dirPath);
      }
    });
  });

  watcher.on('error', (error) => {
    logger.warn('Error occurred in root folder watcher.', { error, rootPath: normalizedRoot });
  });

  rootWatchers.set(rootKey, watcher);
  logger.debug('Started root folder watcher.', { rootPath: normalizedRoot });
};

/** Stops and removes the watcher for a specific root music folder. */
export const stopWatchingRoot = async (rootPath: string): Promise<void> => {
  const rootKey = toPathKey(rootPath);
  const watcher = rootWatchers.get(rootKey);
  if (!watcher) return;

  rootWatchers.delete(rootKey);
  await watcher.close();
  logger.debug('Stopped root folder watcher.', { rootPath: normalizeFolderPath(rootPath) });
};

/** Starts watchers for all configured root music folders (`isRoot = true`). */
export const startWatchingAllRoots = async (): Promise<void> => {
  if (watcherAbortController.signal.aborted) {
    watcherAbortController = new AbortController();
  }
  const roots = await getRootFolders();
  for (const root of roots) {
    startWatchingRoot(root.path);
  }
  logger.debug(`Started watchers for ${roots.length} root music folders.`);
};

/** Stops all active root folder watchers and clears any pending debounced tasks. */
export const stopAllFolderWatchers = async (): Promise<void> => {
  watcherAbortController.abort();

  for (const timer of pendingTimers.values()) {
    clearTimeout(timer);
  }
  pendingTimers.clear();

  const watchers = Array.from(rootWatchers.values());
  rootWatchers.clear();

  await Promise.all(watchers.map((watcher) => watcher.close()));
  logger.debug(`Closed ${watchers.length} root folder watchers.`);
};
