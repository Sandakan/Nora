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
import { isDefaultArtworkPath, removeDefaultAppProtocolFromFilePath } from '../fs/resolveFilePaths';
import logger from '../logger';
import { isAnErrorWithCode } from '../utils/isAnErrorWithCode';
import { generateRandomId } from '../utils/randomId';

const OPTIMIZED_ARTWORK_SIZE = 50;
const OPTIMIZED_ARTWORK_WEBP_OPTIONS = { quality: 50, effort: 0 } as const;
const FULL_RES_ARTWORK_MAX_SIZE = 1000;
const FULL_RES_ARTWORK_WEBP_OPTIONS = { effort: 0 } as const;

export interface PreparedArtworkFiles {
  isDefaultArtwork: boolean;
  artworkPath: string;
  optimizedArtworkPath: string;
  realArtworkPath: string;
  realOptimizedArtworkPath: string;
}

const getDefaultArtworkPaths = (artworkType: QueueTypes): PreparedArtworkFiles => {
  const realDefaultPath =
    artworkType === 'playlist'
      ? playlistCoverImage
      : artworkType === 'album'
        ? albumCoverImage
        : songCoverImage;
  const defaultPath = path.join(DEFAULT_FILE_URL, realDefaultPath);

  return {
    isDefaultArtwork: true,
    artworkPath: defaultPath,
    optimizedArtworkPath: defaultPath,
    realArtworkPath: realDefaultPath,
    realOptimizedArtworkPath: realDefaultPath
  };
};

const createArtworks = async (
  id: string,
  artworkType: QueueTypes,
  artwork?: Buffer | Uint8Array | string
): Promise<PreparedArtworkFiles> => {
  const defaultArtworkPaths = getDefaultArtworkPaths(artworkType);
  if (!artwork) return defaultArtworkPaths;

  await checkForDefaultArtworkSaveLocation();

  const imgPath = path.join(DEFAULT_ARTWORK_SAVE_LOCATION, `${id}.webp`);
  const optimizedImgPath = path.join(DEFAULT_ARTWORK_SAVE_LOCATION, `${id}-optimized.webp`);

  try {
    const pipeline = sharp(artwork, { animated: true });
    const optimizedWrite = pipeline
      .clone()
      .resize(OPTIMIZED_ARTWORK_SIZE, OPTIMIZED_ARTWORK_SIZE)
      .webp(OPTIMIZED_ARTWORK_WEBP_OPTIONS)
      .toFile(optimizedImgPath);

    const fullResWrite = pipeline
      .clone()
      .resize(FULL_RES_ARTWORK_MAX_SIZE, FULL_RES_ARTWORK_MAX_SIZE, {
        fit: 'inside',
        withoutEnlargement: true
      })
      .webp(FULL_RES_ARTWORK_WEBP_OPTIONS)
      .toFile(imgPath);

    const [optimizedResult, fullResResult] = await Promise.allSettled([
      optimizedWrite,
      fullResWrite
    ]);

    if (optimizedResult.status === 'rejected' || fullResResult.status === 'rejected') {
      if (optimizedResult.status === 'rejected') {
        logger.error('Failed to create an optimized song artwork.', {
          error: optimizedResult.reason,
          optimizedImgPath
        });
      }
      if (fullResResult.status === 'rejected') {
        logger.error('Failed to create a full-resolution song artwork.', {
          error: fullResResult.reason,
          imgPath
        });
      }

      if (optimizedResult.status === 'fulfilled') {
        await fs.unlink(optimizedImgPath).catch(() => undefined);
      }
      if (fullResResult.status === 'fulfilled') {
        await fs.unlink(imgPath).catch(() => undefined);
      }
      return defaultArtworkPaths;
    }

    return {
      isDefaultArtwork: false,
      artworkPath: path.join(DEFAULT_FILE_URL, imgPath),
      optimizedArtworkPath: path.join(DEFAULT_FILE_URL, optimizedImgPath),
      realArtworkPath: imgPath,
      realOptimizedArtworkPath: optimizedImgPath
    };
  } catch (error) {
    logger.error('Failed to create a song artwork.', { error });
    return defaultArtworkPaths;
  }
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

/**
 * Generates artwork files on disk (or returns default asset metadata when no artwork buffer is
 * provided). Safe to run before opening a database transaction.
 */
export const prepareArtworkFiles = async (
  artworkType: QueueTypes,
  artwork?: Buffer | Uint8Array | string
): Promise<PreparedArtworkFiles> => {
  const id = generateRandomId();
  return createArtworks(id, artworkType, artwork);
};

/** Persists prepared artwork paths into the `artworks` table inside a database transaction. */
export const persistPreparedArtworks = async (
  prepared: PreparedArtworkFiles,
  trx: DB | DBTransaction = db
): Promise<(typeof artworks.$inferSelect)[]> => {
  return saveArtworks(
    [
      {
        path: prepared.realArtworkPath,
        width: FULL_RES_ARTWORK_MAX_SIZE,
        height: FULL_RES_ARTWORK_MAX_SIZE,
        source: 'LOCAL'
      },
      {
        path: prepared.realOptimizedArtworkPath,
        width: OPTIMIZED_ARTWORK_SIZE,
        height: OPTIMIZED_ARTWORK_SIZE,
        source: 'LOCAL'
      }
    ],
    trx
  );
};

/** Cleans up generated non-default artwork files on disk when a DB transaction fails. */
export const cleanupPreparedArtworks = async (prepared: PreparedArtworkFiles): Promise<void> => {
  if (prepared.isDefaultArtwork) return;

  await Promise.allSettled([
    fs.unlink(prepared.realArtworkPath).catch(() => undefined),
    fs.unlink(prepared.realOptimizedArtworkPath).catch(() => undefined)
  ]);
};

export const storeArtworks = async (
  artworkType: QueueTypes,
  artwork?: Buffer | Uint8Array | string,
  trx: DB | DBTransaction = db
): Promise<(typeof artworks.$inferSelect)[]> => {
  const prepared = await prepareArtworkFiles(artworkType, artwork);
  try {
    return await persistPreparedArtworks(prepared, trx);
  } catch (error) {
    await cleanupPreparedArtworks(prepared);
    logger.error(`Failed to store song artwork.`, { error });
    throw error;
  }
};

export const updateArtworkData = storeArtworks;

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

const isManagedArtworkPath = (rawFilePath: string): boolean => {
  const filePath = removeDefaultAppProtocolFromFilePath(rawFilePath);
  if (!filePath || isDefaultArtworkPath(filePath)) {
    return false;
  }

  const managedRoot = path.resolve(DEFAULT_ARTWORK_SAVE_LOCATION);
  const resolvedTarget = path.resolve(filePath);
  const relative = path.relative(managedRoot, resolvedTarget);

  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
};

const removeManagedArtworkFile = async (rawFilePath: string): Promise<void> => {
  if (!isManagedArtworkPath(rawFilePath)) {
    logger.debug('Skipped removing unmanaged or default artwork path.', { rawFilePath });
    return;
  }

  await removeFileWithRetry(removeDefaultAppProtocolFromFilePath(rawFilePath)).catch(
    manageArtworkRemovalErrors
  );
};

export const removeArtwork = async (artworkPaths: ArtworkPaths, type: QueueTypes = 'songs') => {
  try {
    await removeManagedArtworkFile(artworkPaths.artworkPath);
    await removeManagedArtworkFile(artworkPaths.optimizedArtworkPath);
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

    await Promise.allSettled(artworks.map((artwork) => removeManagedArtworkFile(artwork.path)));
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
