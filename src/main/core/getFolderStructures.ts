import fs from 'fs/promises';
import path from 'path';

import { getDirectories } from '../filesystem';
import { isSupportedMusicFile, normalizeFolderPath } from '../fs/folderPathUtils';
import logger from '../logger';
import { showOpenDialog } from '../main';
import getAllSettledPromises from '../utils/getAllSettledPromises';

const countSupportedSongsInFolder = async (folderPath: string): Promise<number> => {
  try {
    const entries = await fs.readdir(folderPath, { withFileTypes: true });
    return entries.filter((entry) => entry.isFile() && isSupportedMusicFile(entry.name)).length;
  } catch (error) {
    logger.error('Failed to count songs in folder.', { error, folderPath });
    return 0;
  }
};

export const generateFolderStructure = async (
  dir: string
): Promise<FolderStructure | undefined> => {
  const normalizedDir = normalizeFolderPath(dir);
  try {
    const [directSongCount, subDirs] = await Promise.all([
      countSupportedSongsInFolder(normalizedDir),
      getDirectories(normalizedDir)
    ]);

    const structure: FolderStructure = {
      path: normalizedDir,
      subFolders: [],
      noOfSongs: directSongCount
    };

    if (Array.isArray(subDirs) && subDirs.length > 0) {
      const subDirsStructurePromise = subDirs.map((subDir) => generateFolderStructure(subDir));
      const { fulfilled: subDirsStructures } = await getAllSettledPromises(subDirsStructurePromise);
      const filteredSubDirsStructures = subDirsStructures.filter(
        (x): x is FolderStructure => x !== undefined
      );

      structure.subFolders.push(...filteredSubDirsStructures);

      const subDirNoOfSongs = filteredSubDirsStructures
        .map((x) => x.noOfSongs || 0)
        .reduce((prevValue, currValue) => prevValue + currValue, 0);

      structure.noOfSongs = (structure.noOfSongs ?? 0) + subDirNoOfSongs;
    }
    return structure;
  } catch (error) {
    logger.error('Failed to analyse folder structure.', { error, dir: path.normalize(dir) });
    return undefined;
  }
};

export const getFolderStructures = async (): Promise<FolderStructure[]> => {
  const musicFolderPaths = await showOpenDialog();

  const { fulfilled: folderStructures } = await getAllSettledPromises(
    musicFolderPaths.map((folderPath) => generateFolderStructure(folderPath))
  );

  return folderStructures.filter((x): x is FolderStructure => x !== undefined);
};
