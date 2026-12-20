import { getAllFolders, upsertFolder } from '@main/db/queries/folders';

import { normalizeFolderPath, toPathKey } from '../fs/folderPathUtils';
import { startWatchingRoot } from '../fs/folderWatcherManager';
import parseFolderStructuresForSongPaths from '../fs/parseFolderStructuresForSongPaths';
import logger from '../logger';
import { dataUpdateEvent } from '../main';
import { ingestSongsWithWorkers } from '../parseSong/ingestSongsPipeline';
import { timeEnd, timeStart } from '../utils/measureTimeUsage';

const filterExistingStructures = (
  structures: FolderStructure[],
  existingFolderKeys: Set<string>
): FolderStructure[] => {
  const parents: FolderStructure[] = [];

  for (const structure of structures) {
    const normalizedPath = normalizeFolderPath(structure.path);
    const exists = existingFolderKeys.has(toPathKey(normalizedPath));

    if (exists) {
      if (structure.subFolders.length > 0) {
        parents.push(...filterExistingStructures(structure.subFolders, existingFolderKeys));
      }
    } else {
      const subFolders = filterExistingStructures(structure.subFolders, existingFolderKeys);
      parents.push({ ...structure, path: normalizedPath, subFolders });
    }
  }

  return parents;
};

const addMusicFromFolderStructures = async (
  structures: FolderStructure[],
  abortSignal?: AbortSignal
) => {
  logger.debug('Started the process of linking music folders to the library.');
  logger.info('Added new song folders to the app.', {
    folderPaths: structures.map((x) => x.path)
  });

  const existingFolders = await getAllFolders();
  const existingFolderKeys = new Set(existingFolders.map((folder) => toPathKey(folder.path)));

  // Promote any top-level selected folder that already existed as a subfolder to a root folder
  for (const structure of structures) {
    const existing = existingFolders.find((f) => toPathKey(f.path) === toPathKey(structure.path));
    if (existing && !existing.isRoot) {
      await upsertFolder(existing.path, true);
      startWatchingRoot(existing.path);
    }
  }

  const eligibleStructures = filterExistingStructures(structures, existingFolderKeys);
  const songPathsData = await parseFolderStructuresForSongPaths(eligibleStructures);

  const startTime = timeStart();
  const summary = await ingestSongsWithWorkers(
    songPathsData.map((songPathData) => ({
      songPath: songPathData.songPath,
      folderId: songPathData.folder.id
    })),
    {
      abortSignal,
      emitProgress: true,
      noRendererMessages: songPathsData.length > 10,
      scheduleFallbackPalettes: true
    }
  );
  timeEnd(startTime, 'Time to parse the whole folder');

  logger.debug(
    `Successfully parsed ${summary.committed} of ${songPathsData.length} songs from the selected music folders (skipped=${summary.skippedExisting}, failed=${summary.failed}).`,
    {
      folderPaths: eligibleStructures.map((x) => x.path)
    }
  );
  dataUpdateEvent('userData/musicFolder');
};

export default addMusicFromFolderStructures;
