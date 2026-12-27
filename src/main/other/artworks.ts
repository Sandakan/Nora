import fsSync from 'fs';
import fs from 'fs/promises';
import path from 'path';

import { db } from '@main/db/db';
import { deleteArtworks, saveArtworks } from '@main/db/queries/artworks';
import type { artworks } from '@main/db/schema';
import { app } from 'electron';
import sharp from 'sharp';

import albumCoverImage from '../../renderer/src/assets/images/webp/album_cover_default.webp?asset';
import playlistCoverImage from '../../renderer/src/assets/images/webp/playlist_cover_default.webp?asset';
// import { timeEnd, timeStart } from '../utils/measureTimeUsage';
import songCoverImage from '../../renderer/src/assets/images/webp/song_cover_default.webp?asset';
import { DEFAULT_ARTWORK_SAVE_LOCATION, DEFAULT_FILE_URL } from '../filesystem';
import { removeDefaultAppProtocolFromFilePath } from '../fs/resolveFilePaths';
import logger from '../logger';
import { isAnErrorWithCode } from '../utils/isAnErrorWithCode';
import { generateRandomId } from '../utils/randomId';

const createArtworks = async (
  id: string,
  artworkType: QueueTypes,
  artwork?: Buffer | Uint8Array | string
) => {
  const realDefaultPath =
    artworkType === 'playlist'
      ? playlistCoverImage
      : artworkType === 'album'
        ? albumCoverImage
        : songCoverImage;
  const defaultPath = path.join(DEFAULT_FILE_URL, realDefaultPath);

  const defaultArtworkPaths = {
    isDefaultArtwork: true,
    artworkPath: defaultPath,
    optimizedArtworkPath: defaultPath,
    realArtworkPath: realDefaultPath,
    realOptimizedArtworkPath: realDefaultPath
  };
  // const start = timeStart();
  if (artwork) {
    const imgPath = path.join(DEFAULT_ARTWORK_SAVE_LOCATION, `${id}.webp`);
    const optimizedImgPath = path.join(DEFAULT_ARTWORK_SAVE_LOCATION, `${id}-optimized.webp`);

    try {
      await sharp(artwork)
        .webp({ quality: 50, effort: 0 })
        .resize(50, 50)
        .toFile(optimizedImgPath)
        .catch((error) => {
          logger.error(`Failed to create an optimized song artwork.`, { error, optimizedImgPath });
          throw error;
        });

      // const start1 = timeEnd(start, 'Time to save optimized artwork.');

      try {
        await sharp(artwork, { animated: true }).webp().toFile(imgPath);
        // .then(() => timeEnd(start1, 'Time to save full-resolution artwork.'))
      } catch (error) {
        logger.error(`Failed to create an full-resolution song artwork.`, {
          error,
          imgPath
        });
        // Clean up the optimized file so a failed full-res write does not leave orphan artwork.
        await fs.unlink(optimizedImgPath).catch(() => undefined);
        throw error;
      }

      return {
        isDefaultArtwork: false,
        artworkPath: path.join(DEFAULT_FILE_URL, imgPath),
        optimizedArtworkPath: path.join(DEFAULT_FILE_URL, optimizedImgPath),
        realArtworkPath: imgPath,
        realOptimizedArtworkPath: optimizedImgPath
      };
    } catch (error) {
      logger.error(`Failed to create a song artwork.`, { error });
      return defaultArtworkPaths;
    }
  }
  return defaultArtworkPaths;
};

const checkForDefaultArtworkSaveLocation = async () => {
  try {
    await fs.stat(DEFAULT_ARTWORK_SAVE_LOCATION);
  } catch (error) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ('code' in (error as any) && (error as any).code === 'ENOENT') {
      await fs.mkdir(DEFAULT_ARTWORK_SAVE_LOCATION);
    } else
      logger.error(`Error occurred when checking for default artwork save location.`, { error });
  }
};

export const storeArtworks = async (
  artworkType: QueueTypes,
  artwork?: Buffer | Uint8Array | string,
  trx: DB | DBTransaction = db
): Promise<(typeof artworks.$inferSelect)[]> => {
  try {
    // const start = timeStart();

    const id = generateRandomId();
    await checkForDefaultArtworkSaveLocation();

    // const start1 = timeEnd(start, 'Time to check for default artwork location');

    const result = await createArtworks(id, artworkType, artwork);
    const data = await saveArtworks(
      [
        { path: result.realArtworkPath, width: 1000, height: 1000, source: 'LOCAL' }, // Full resolution song artwork
        { path: result.realOptimizedArtworkPath, width: 50, height: 50, source: 'LOCAL' } // Optimized song artwork
      ],
      trx
    );

    // timeEnd(start, 'Time to create artwork');
    // timeEnd(start1, 'Total time to finish artwork storing process');
    return data;
  } catch (error) {
    logger.error(`Failed to store song artwork.`, { error });
    throw error;
  }
};

export const updateArtworkData = async (
  artworkType: QueueTypes,
  artwork?: Buffer | Uint8Array | string,
  trx: DB | DBTransaction = db
): Promise<(typeof artworks.$inferSelect)[]> => {
  try {
    // const start = timeStart();

    const id = generateRandomId();
    await checkForDefaultArtworkSaveLocation();

    // const start1 = timeEnd(start, 'Time to check for default artwork location');

    const result = await createArtworks(id, artworkType, artwork);
    const data = await saveArtworks(
      [
        { path: result.realArtworkPath, width: 1000, height: 1000, source: 'LOCAL' }, // Full resolution song artwork
        { path: result.realOptimizedArtworkPath, width: 50, height: 50, source: 'LOCAL' } // Optimized song artwork
      ],
      trx
    );

    // timeEnd(start, 'Time to create artwork');
    // timeEnd(start1, 'Total time to finish artwork storing process');
    return data;
  } catch (error) {
    logger.error(`Failed to store song artwork.`, { error });
    throw error;
  }
};

const ARTWORK_UNLINK_RETRY_DELAYS_MS = [100, 250, 500, 1000] as const;
const TRANSIENT_UNLINK_ERROR_CODES = new Set(['EBUSY', 'EPERM', 'EAGAIN', 'EACCES']);

const isTransientUnlinkError = (error: unknown): boolean =>
  isAnErrorWithCode(error) &&
  typeof error.code === 'string' &&
  TRANSIENT_UNLINK_ERROR_CODES.has(error.code);

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const removeFileWithRetry = async (filePath: string): Promise<void> => {
  for (let attempt = 0; attempt <= ARTWORK_UNLINK_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      await fs.unlink(filePath);
      return;
    } catch (error) {
      if (isTransientUnlinkError(error) && attempt < ARTWORK_UNLINK_RETRY_DELAYS_MS.length) {
        await delay(ARTWORK_UNLINK_RETRY_DELAYS_MS[attempt]);
        continue;
      }
      throw error;
    }
  }
};

const manageArtworkRemovalErrors = (error: Error) => {
  if (isAnErrorWithCode(error) && error.code === 'ENOENT')
    return logger.error('Failed to remove artwork.', { error });
  throw error;
};

export const removeArtwork = async (artworkPaths: ArtworkPaths, type: QueueTypes = 'songs') => {
  try {
    await removeFileWithRetry(removeDefaultAppProtocolFromFilePath(artworkPaths.artworkPath)).catch(
      manageArtworkRemovalErrors
    );
    await removeFileWithRetry(
      removeDefaultAppProtocolFromFilePath(artworkPaths.optimizedArtworkPath)
    ).catch(manageArtworkRemovalErrors);
  } catch (error) {
    logger.error(`Failed to remove a ${type} artwork.`, { error, artworkPaths });
    throw new Error(`Error occurred when removing a ${type} artwork.`);
  }
};

/**
 * Removes artworks from the database and deletes their corresponding files from the filesystem.
 * Make sure to unlink any associations (e.g., songs, albums) before calling this function due to
 * foreign key constraints having `ON DELETE CASCADE`, which may lead to unintended deletions.
 *
 * @param artworkIds - Array of artwork IDs to be removed.
 * @param trx - Optional database transaction or connection to use. Defaults to the main database
 *   connection.
 * @returns A promise that resolves when all specified artworks have been removed.
 * @throws Throws an error if the removal process fails.
 */
export const removeArtworks = async (artworkIds: number[], trx: DB | DBTransaction = db) => {
  try {
    const artworks = await deleteArtworks(artworkIds, trx);

    await Promise.allSettled(
      artworks.map((artwork) =>
        removeFileWithRetry(removeDefaultAppProtocolFromFilePath(artwork.path)).catch(
          manageArtworkRemovalErrors
        )
      )
    );
  } catch (error) {
    logger.error('Failed to remove artwork.', { error });
    throw new Error('Error occurred when removing artwork.');
  }
};

export const removeSongArtworkFromUnknownSource = async (artworkPath: string) => {
  try {
    await fs.unlink(removeDefaultAppProtocolFromFilePath(artworkPath));
    return true;
  } catch {
    logger.error('Failed to remove artwork of a song from an unknown source.', { artworkPath });
    throw new Error('Error occurred when removing artwork of a song from an unknown source.');
  }
};

const createTempFolder = async (folderPath: string) => {
  try {
    await fs.stat(folderPath);
    return true;
  } catch (error) {
    if (isAnErrorWithCode(error) && error.code === 'ENOENT') {
      await fs.mkdir(folderPath);
      return true;
    }
    logger.error(`Failed to create temp folder.`, { error });
    return false;
  }
};

export const createTempArtwork = async (artwork: Uint8Array | Buffer | string) => {
  try {
    const tempFolder = path.join(app.getPath('userData'), 'temp_artworks');
    await createTempFolder(tempFolder);

    const artworkPath = path.resolve(tempFolder, `${generateRandomId()}.webp`);
    await sharp(artwork).toFile(artworkPath);
    return artworkPath;
  } catch (error) {
    logger.error(`Failed to create a temporary artwork.`, { error });
    return undefined;
  }
};

export const clearTempArtworkFolder = () => {
  const tempFolder = path.join(app.getPath('userData'), 'temp_artworks');

  try {
    if (fsSync.existsSync(tempFolder)) {
      const entries = fsSync.readdirSync(tempFolder);

      for (const entry of entries) {
        fsSync.rmSync(path.join(tempFolder, entry), { recursive: true, force: true });
      }

      return logger.debug('Successfully cleared the contents in the temp_folder.');
    }
    return undefined;
  } catch (error) {
    logger.error('Failed to clear contents in the temp_artwork folder.', { error });
    return undefined;
  }
};
