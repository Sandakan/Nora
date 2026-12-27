import fs from 'fs/promises';
import path from 'path';

import logger from '../logger';
import { isSupportedMusicFile, normalizeFolderPath, toPathKey } from './folderPathUtils';

export interface AudioFileSnapshot {
  path: string;
  folderPath: string;
  mtimeMs: number;
  birthtimeMs: number;
}

export interface DirectoryWalkResult {
  directories: string[];
  audioFiles: Map<string, AudioFileSnapshot>;
}

/**
 * Non-blocking recursive directory walker using `fs.promises.opendir`. Collects all non-symlink
 * directories and supported audio files under `rootPath`.
 */
export const walkDirectoryAsync = async (rootPath: string): Promise<DirectoryWalkResult> => {
  const normalizedRoot = normalizeFolderPath(rootPath);
  const directories: string[] = [];
  const audioFiles = new Map<string, AudioFileSnapshot>();

  const walk = async (dirPath: string): Promise<void> => {
    directories.push(dirPath);

    let dirHandle: Awaited<ReturnType<typeof fs.opendir>> | undefined;
    const subDirs: string[] = [];
    const fileCandidates: string[] = [];

    try {
      dirHandle = await fs.opendir(dirPath);
      for await (const dirent of dirHandle) {
        const fullPath = normalizeFolderPath(path.join(dirPath, dirent.name));
        if (dirent.isDirectory()) {
          subDirs.push(fullPath);
        } else if (dirent.isFile() && isSupportedMusicFile(dirent.name)) {
          fileCandidates.push(fullPath);
        }
      }
    } catch (error) {
      logger.error('Failed to read directory during async walk.', { error, dirPath });
      return;
    }

    if (fileCandidates.length > 0) {
      await Promise.all(
        fileCandidates.map(async (filePath) => {
          try {
            const stats = await fs.stat(filePath);
            audioFiles.set(toPathKey(filePath), {
              path: filePath,
              folderPath: dirPath,
              mtimeMs: stats.mtimeMs,
              birthtimeMs: stats.birthtimeMs
            });
          } catch (error) {
            logger.warn('Failed to stat audio file during async walk.', { error, filePath });
          }
        })
      );
    }

    if (subDirs.length > 0) {
      await Promise.all(subDirs.map((subDir) => walk(subDir)));
    }
  };

  await walk(normalizedRoot);
  return { directories, audioFiles };
};
