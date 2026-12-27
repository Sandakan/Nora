import fs from 'fs/promises';
import path from 'path';

import { db } from '@main/db/db';
import { type MusicFolderRow, upsertFoldersBatch } from '@main/db/queries/folders';

import logger from '../logger';
import { sendMessageToRenderer } from '../main';
import { isSupportedMusicFile, normalizeFolderPath } from './folderPathUtils';
import { startWatchingRoot } from './folderWatcherManager';

export interface FlatFolderInput {
  path: string;
  isRoot: boolean;
}

export const flattenFolderStructures = (
  folderStructures: FolderStructure[],
  isTopLevel = true
): FlatFolderInput[] => {
  const result: FlatFolderInput[] = [];

  for (const structure of folderStructures) {
    result.push({
      path: normalizeFolderPath(structure.path),
      isRoot: isTopLevel
    });

    if (structure.subFolders.length > 0) {
      result.push(...flattenFolderStructures(structure.subFolders, false));
    }
  }

  return result;
};

export const getSupportedAudioPathsInFolder = async (folderPath: string): Promise<string[]> => {
  try {
    const entries = await fs.readdir(folderPath, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && isSupportedMusicFile(entry.name))
      .map((entry) => normalizeFolderPath(path.join(folderPath, entry.name)));
  } catch (error) {
    logger.error('Failed to get audio file paths from folder.', { error, folderPath });
    return [];
  }
};

const parseFolderStructuresForSongPaths = async (
  folderStructures: FolderStructure[]
): Promise<Array<{ songPath: string; folder: MusicFolderRow }>> => {
  const flatFolders = flattenFolderStructures(folderStructures, true);

  sendMessageToRenderer({
    messageCode: 'FOLDER_PARSED_FOR_DIRECTORIES',
    data: {
      count: flatFolders.length,
      folderCount: folderStructures.length
    }
  });

  if (flatFolders.length === 0) {
    return [];
  }

  const savedFolders = await db.transaction(async (trx) => {
    return upsertFoldersBatch(flatFolders, trx);
  });

  for (const folder of savedFolders) {
    if (folder.isRoot) {
      startWatchingRoot(folder.path);
    }
  }

  const perFolderFiles = await Promise.all(
    savedFolders.map(async (folder) => {
      const songPaths = await getSupportedAudioPathsInFolder(folder.path);
      return songPaths.map((songPath) => ({ songPath, folder }));
    })
  );

  const allSongPaths = perFolderFiles.flat();

  logger.info('Parsed selected folders successfully.', {
    songCount: allSongPaths.length,
    subFolderCount: flatFolders.length,
    selectedFolderCount: folderStructures.length
  });

  return allSongPaths;
};

export default parseFolderStructuresForSongPaths;
