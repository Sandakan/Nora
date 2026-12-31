import path from 'path';

import { deleteFoldersByIds, getAllFolders } from '@main/db/queries/folders';
import { getSongsInFolders } from '@main/db/queries/songs';

import { saveAbortController } from '../fs/controlAbortControllers';
import { isPathInside, isSamePath, normalizeFolderPath } from '../fs/folderPathUtils';
import { stopWatchingRoot } from '../fs/folderWatcherManager';
import logger from '../logger';
import { dataUpdateEvent, sendMessageToRenderer } from '../main';
import removeSongsFromLibrary from '../removeSongsFromLibrary';

const abortController = new AbortController();
saveAbortController('removeMusicFolder', abortController);

const getSongPathsRelatedToFolders = async (folders: { id: number }[]) => {
  const songsInFolders = await getSongsInFolders(
    folders.map((folder) => folder.id),
    {
      skipBlacklistedFolders: true,
      skipBlacklistedSongs: true
    }
  );
  return songsInFolders.map((song) => song.path);
};

const removeMusicFolder = async (folderPath: string): Promise<boolean> => {
  const normalizedTarget = normalizeFolderPath(folderPath);
  logger.debug('Started the process of removing a folder from the library.', {
    folderPath: normalizedTarget
  });

  const pathBaseName = path.basename(normalizedTarget);
  const folders = await getAllFolders();
  const targetFolder = folders.find((folder) => isSamePath(folder.path, normalizedTarget));

  if (!targetFolder) {
    return false;
  }

  if (targetFolder.isRoot) {
    await stopWatchingRoot(targetFolder.path);
  }

  const relatedFolders = folders.filter(
    (folder) =>
      isSamePath(folder.path, normalizedTarget) || isPathInside(folder.path, normalizedTarget)
  );

  if (relatedFolders.length > 0) {
    const songPathsRelatedToFolders = await getSongPathsRelatedToFolders(relatedFolders);
    logger.debug(
      `${relatedFolders.length} directories matched under '${pathBaseName}'. ${songPathsRelatedToFolders.length} files inside these directories will be removed from the library.`,
      {
        subDirectories: relatedFolders.map((folder) => folder.path),
        pathBaseName,
        songCount: songPathsRelatedToFolders.length
      }
    );

    try {
      if (songPathsRelatedToFolders.length > 0) {
        await removeSongsFromLibrary(songPathsRelatedToFolders, abortController.signal);
      }

      await deleteFoldersByIds(relatedFolders.map((folder) => folder.id));
      dataUpdateEvent('userData/musicFolder');

      sendMessageToRenderer({
        messageCode:
          songPathsRelatedToFolders.length > 0
            ? 'MUSIC_FOLDER_DELETED'
            : 'EMPTY_MUSIC_FOLDER_DELETED',
        data: {
          name: pathBaseName,
          count: songPathsRelatedToFolders.length
        }
      });

      logger.debug('Deleted folder(s) from the library.', {
        folderPath: normalizedTarget,
        removedFolderCount: relatedFolders.length,
        removedSongCount: songPathsRelatedToFolders.length
      });
    } catch (error) {
      logger.error('Failed to delete folder from the library.', {
        error,
        folderPath: normalizedTarget
      });
    }
  }

  return true;
};

export default removeMusicFolder;
