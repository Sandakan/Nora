import crypto from 'crypto';
import fsSync from 'fs';
import fs from 'fs/promises';
import path from 'path';

import { db } from '@main/db/db';
import { deleteArtworks, getArtworksByPaths, saveArtworks } from '@main/db/queries/artworks';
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

export const OPTIMIZED_ARTWORK_SIZE = 50;
export const OPTIMIZED_ARTWORK_WEBP_OPTIONS = { quality: 50, effort: 0 } as const;
export const FULL_RES_ARTWORK_MAX_SIZE = 1000;
export const FULL_RES_ARTWORK_WEBP_OPTIONS = { effort: 0 } as const;
const ARTWORK_HASH_LENGTH = 16;

export const computeArtworkHash = (buffer: Buffer | Uint8Array): string =>
  crypto.createHash('sha256').update(buffer).digest('hex').slice(0, ARTWORK_HASH_LENGTH);

export interface PreparedArtworkFiles {
  isDefaultArtwork: boolean;
  wasNewlyWritten?: boolean;
  newlyWrittenPaths?: string[];
  hash?: string;
  artworkPath: string;
  optimizedArtworkPath: string;
  realArtworkPath: string;
  realOptimizedArtworkPath: string;
}

const pendingArtworkPathRefs = new Map<string, number>();

export const retainArtworkPaths = (filePaths: readonly string[]): void => {
  for (const filePath of new Set(filePaths)) {
    if (!filePath) continue;
    pendingArtworkPathRefs.set(filePath, (pendingArtworkPathRefs.get(filePath) ?? 0) + 1);
  }
};

export const releaseArtworkPaths = (filePaths: readonly string[]): void => {
  for (const filePath of new Set(filePaths)) {
    if (!filePath) continue;
    const count = pendingArtworkPathRefs.get(filePath) ?? 0;
    if (count <= 1) {
      pendingArtworkPathRefs.delete(filePath);
    } else {
      pendingArtworkPathRefs.set(filePath, count - 1);
    }
  }
};

export const getDefaultArtworkPaths = (artworkType: QueueTypes): PreparedArtworkFiles => {
  const realDefaultPath =
    artworkType === 'playlist'
      ? playlistCoverImage
      : artworkType === 'album'
        ? albumCoverImage
        : songCoverImage;
  const defaultPath = path.join(DEFAULT_FILE_URL, realDefaultPath);

  return {
    isDefaultArtwork: true,
    wasNewlyWritten: false,
    artworkPath: defaultPath,
    optimizedArtworkPath: defaultPath,
    realArtworkPath: realDefaultPath,
    realOptimizedArtworkPath: realDefaultPath
  };
};

const fileExists = async (filePath: string): Promise<boolean> => {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
};

const writeFileAtomically = async (tempPath: string, finalPath: string): Promise<boolean> => {
  try {
    await fs.rename(tempPath, finalPath);
    return true;
  } catch (error) {
    // On Windows, concurrent writers racing on the same content-addressed hash can hit EEXIST/EPERM.
    if (
      isAnErrorWithCode(error) &&
      (error.code === 'EEXIST' || error.code === 'EPERM' || error.code === 'EBUSY') &&
      (await fileExists(finalPath))
    ) {
      await fs.unlink(tempPath).catch(() => undefined);
      return false;
    }
    await fs.unlink(tempPath).catch(() => undefined);
    throw error;
  }
};

const createArtworks = async (
  id: string,
  artworkType: QueueTypes,
  artwork?: Buffer | Uint8Array | string,
  hash?: string
): Promise<PreparedArtworkFiles> => {
  const defaultArtworkPaths = getDefaultArtworkPaths(artworkType);
  if (!artwork) return defaultArtworkPaths;

  await checkForDefaultArtworkSaveLocation();

  const imgPath = path.join(DEFAULT_ARTWORK_SAVE_LOCATION, `${id}.webp`);
  const optimizedImgPath = path.join(DEFAULT_ARTWORK_SAVE_LOCATION, `${id}-optimized.webp`);

  let fullExists = false;
  let optExists = false;

  // Skip Sharp encoding when content-addressed artwork files already exist on disk.
  if (hash) {
    [fullExists, optExists] = await Promise.all([
      fileExists(imgPath),
      fileExists(optimizedImgPath)
    ]);
    if (fullExists && optExists) {
      return {
        isDefaultArtwork: false,
        wasNewlyWritten: false,
        newlyWrittenPaths: [],
        hash,
        artworkPath: path.join(DEFAULT_FILE_URL, imgPath),
        optimizedArtworkPath: path.join(DEFAULT_FILE_URL, optimizedImgPath),
        realArtworkPath: imgPath,
        realOptimizedArtworkPath: optimizedImgPath
      };
    }
  }

  const uniqueSuffix = `${process.pid}.${generateRandomId()}`;
  const tempImgPath = path.join(DEFAULT_ARTWORK_SAVE_LOCATION, `${id}.${uniqueSuffix}.tmp.webp`);
  const tempOptimizedImgPath = path.join(
    DEFAULT_ARTWORK_SAVE_LOCATION,
    `${id}.${uniqueSuffix}-optimized.tmp.webp`
  );

  try {
    const pipeline = sharp(artwork, { animated: true });
    const optimizedWrite = optExists
      ? Promise.resolve(null)
      : pipeline
          .clone()
          .resize(OPTIMIZED_ARTWORK_SIZE, OPTIMIZED_ARTWORK_SIZE)
          .webp(OPTIMIZED_ARTWORK_WEBP_OPTIONS)
          .toFile(tempOptimizedImgPath);

    const fullResWrite = fullExists
      ? Promise.resolve(null)
      : pipeline
          .clone()
          .resize(FULL_RES_ARTWORK_MAX_SIZE, FULL_RES_ARTWORK_MAX_SIZE, {
            fit: 'inside',
            withoutEnlargement: true
          })
          .webp(FULL_RES_ARTWORK_WEBP_OPTIONS)
          .toFile(tempImgPath);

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

      await Promise.allSettled([
        fs.unlink(tempOptimizedImgPath).catch(() => undefined),
        fs.unlink(tempImgPath).catch(() => undefined)
      ]);
      return defaultArtworkPaths;
    }

    const [wroteOpt, wroteFull] = await Promise.all([
      optExists
        ? Promise.resolve(false)
        : writeFileAtomically(tempOptimizedImgPath, optimizedImgPath),
      fullExists ? Promise.resolve(false) : writeFileAtomically(tempImgPath, imgPath)
    ]);

    const newlyWrittenPaths: string[] = [];
    if (wroteFull) newlyWrittenPaths.push(imgPath);
    if (wroteOpt) newlyWrittenPaths.push(optimizedImgPath);

    return {
      isDefaultArtwork: false,
      wasNewlyWritten: newlyWrittenPaths.length > 0,
      newlyWrittenPaths,
      hash,
      artworkPath: path.join(DEFAULT_FILE_URL, imgPath),
      optimizedArtworkPath: path.join(DEFAULT_FILE_URL, optimizedImgPath),
      realArtworkPath: imgPath,
      realOptimizedArtworkPath: optimizedImgPath
    };
  } catch (error) {
    await Promise.allSettled([
      fs.unlink(tempOptimizedImgPath).catch(() => undefined),
      fs.unlink(tempImgPath).catch(() => undefined)
    ]);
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
 * Generates content-addressed artwork files on disk (or returns default asset metadata when no
 * artwork buffer is provided). Safe to run before opening a database transaction.
 */
export const prepareArtworkFiles = async (
  artworkType: QueueTypes,
  artwork?: Buffer | Uint8Array | string
): Promise<PreparedArtworkFiles> => {
  if (artwork && typeof artwork !== 'string') {
    const hash = computeArtworkHash(artwork);
    return createArtworks(hash, artworkType, artwork, hash);
  }
  const id = generateRandomId();
  return createArtworks(id, artworkType, artwork);
};

/**
 * Persists prepared artwork paths into the `artworks` table inside a database transaction. Reuses
 * existing rows when content-addressed paths are already present.
 */
export const persistPreparedArtworks = async (
  prepared: PreparedArtworkFiles,
  trx: DB | DBTransaction = db
): Promise<(typeof artworks.$inferSelect)[]> => {
  const fullKey = `${prepared.realArtworkPath}:${FULL_RES_ARTWORK_MAX_SIZE}x${FULL_RES_ARTWORK_MAX_SIZE}`;
  const optKey = `${prepared.realOptimizedArtworkPath}:${OPTIMIZED_ARTWORK_SIZE}x${OPTIMIZED_ARTWORK_SIZE}`;
  const artworkKey = (row: typeof artworks.$inferSelect) =>
    `${row.path}:${row.width}x${row.height}`;

  const existing = await getArtworksByPaths(
    Array.from(new Set([prepared.realArtworkPath, prepared.realOptimizedArtworkPath])),
    trx
  );
  const existingByKey = new Map(existing.map((row) => [artworkKey(row), row]));
  const fullExisting = existingByKey.get(fullKey);
  const optExisting = existingByKey.get(optKey);

  if (fullExisting && optExisting) {
    return [fullExisting, optExisting];
  }

  const missingToInsert: {
    path: string;
    width: number;
    height: number;
    source: 'LOCAL';
  }[] = [];

  if (!fullExisting) {
    missingToInsert.push({
      path: prepared.realArtworkPath,
      width: FULL_RES_ARTWORK_MAX_SIZE,
      height: FULL_RES_ARTWORK_MAX_SIZE,
      source: 'LOCAL'
    });
  }
  if (!optExisting) {
    missingToInsert.push({
      path: prepared.realOptimizedArtworkPath,
      width: OPTIMIZED_ARTWORK_SIZE,
      height: OPTIMIZED_ARTWORK_SIZE,
      source: 'LOCAL'
    });
  }

  const inserted = await saveArtworks(missingToInsert, trx);
  const byKey = new Map([
    ...existing.map((row) => [artworkKey(row), row] as const),
    ...inserted.map((row) => [artworkKey(row), row] as const)
  ]);

  const fullRow = byKey.get(fullKey);
  const optRow = byKey.get(optKey);
  return [fullRow, optRow].filter((row): row is typeof artworks.$inferSelect => Boolean(row));
};

/**
 * Cleans up newly generated non-default artwork files on disk when a DB transaction fails. Never
 * deletes pre-existing shared content-addressed files, files held by concurrent in-flight writes,
 * or files already referenced by committed rows in the `artworks` table.
 */
export const cleanupPreparedArtworks = async (prepared: PreparedArtworkFiles): Promise<void> => {
  if (prepared.isDefaultArtwork || prepared.wasNewlyWritten === false) return;

  const candidatePaths = Array.from(
    new Set(
      (
        prepared.newlyWrittenPaths ?? [prepared.realArtworkPath, prepared.realOptimizedArtworkPath]
      ).filter((filePath) => Boolean(filePath) && (pendingArtworkPathRefs.get(filePath) ?? 0) === 0)
    )
  );
  if (candidatePaths.length === 0) return;

  let committedPaths = new Set<string>();
  try {
    const existingRows = await getArtworksByPaths(candidatePaths);
    committedPaths = new Set(existingRows.map((row) => row.path));
  } catch (error) {
    logger.debug('Skipping DB artwork-reference check during rollback cleanup.', { error });
  }

  const exclusivelyOwnedPaths = candidatePaths.filter(
    (filePath) => !committedPaths.has(filePath) && (pendingArtworkPathRefs.get(filePath) ?? 0) === 0
  );
  if (exclusivelyOwnedPaths.length === 0) return;

  await Promise.allSettled(
    exclusivelyOwnedPaths.map((filePath) => fs.unlink(filePath).catch(() => undefined))
  );
};

export const removeManagedArtworkFilesByPaths = async (rawPaths: string[]): Promise<void> => {
  await Promise.allSettled(rawPaths.map((rawPath) => removeManagedArtworkFile(rawPath)));
};

const CURRENT_PID_TEMP_MARKER = `.${process.pid}.`;

/**
 * Removes leftover `*.tmp.webp` artwork temp files left by a prior sudden crash while preserving
 * temp files written by the current running process and its worker threads.
 */
export const cleanupStaleArtworkTempFiles = async (
  artworkDir: string = DEFAULT_ARTWORK_SAVE_LOCATION
): Promise<number> => {
  try {
    const entries = await fs.readdir(artworkDir);
    const tmpFiles = entries.filter(
      (name) => name.endsWith('.tmp.webp') && !name.includes(CURRENT_PID_TEMP_MARKER)
    );
    await Promise.allSettled(
      tmpFiles.map((name) => fs.unlink(path.join(artworkDir, name)).catch(() => undefined))
    );
    if (tmpFiles.length > 0) {
      logger.debug(`Cleaned up ${tmpFiles.length} stale artwork temp file(s).`, { artworkDir });
    }
    return tmpFiles.length;
  } catch (error) {
    if (isAnErrorWithCode(error) && error.code === 'ENOENT') return 0;
    logger.debug('Failed to clean up stale artwork temp files.', { error, artworkDir });
    return 0;
  }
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
