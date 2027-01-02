import { readFile, stat } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

import { SpecialPlaylists } from '@common/playlists.enum';
import { getPlaylistByName, linkSongsWithPlaylist } from '@main/db/queries/playlists';
import { getSongsInPathList, updateSongReactions } from '@main/db/queries/songs';
import type { OpenDialogOptions } from 'electron';

import { appPreferences } from '../../../package.json';
import logger from '../logger';
import { dataUpdateEvent, sendMessageToRenderer, showOpenDialog } from '../main';
import addNewPlaylist from './addNewPlaylist';

const MAX_PLAYLIST_FILE_SIZE = 25 * 1024 * 1024;
const ALLOWED_PLAYLIST_EXTENSIONS = new Set(['.m3u8', '.m3u']);

const DEFAULT_IMPORT_DIALOG_OPTIONS: OpenDialogOptions = {
  title: `Select a Destination where your M3U8/M3U file is`,
  buttonLabel: 'Select M3U8/M3U file',
  properties: ['openFile', 'multiSelections'],
  filters: [
    { name: 'M3U8/M3U Files', extensions: ['m3u8', 'm3u'] },
    { name: 'All Files', extensions: ['*'] }
  ]
};

const hasSupportedMusicExtension = (filePath: string) => {
  const ext = path.extname(filePath).slice(1).toLowerCase();
  return ext.length > 0 && appPreferences.supportedMusicExtensions.includes(ext);
};

const REMOTE_URL_SCHEME_REGEX = /^[a-z][a-z\d+.-]*:\/\//i;

const safeDecodeURIComponent = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const toPathLookupKey = (filePath: string, platform: NodeJS.Platform = process.platform) =>
  platform === 'win32' ? filePath.toLowerCase() : filePath;

export const normalizePlaylistEntryPath = (line: string, playlistDir?: string): string | null => {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;

  const unquoted =
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
      ? trimmed.slice(1, -1).trim()
      : trimmed;

  if (!unquoted) return null;

  let candidate = unquoted;
  if (/^file:\/\//i.test(candidate)) {
    try {
      candidate = fileURLToPath(candidate);
    } catch {
      return null;
    }
  } else if (REMOTE_URL_SCHEME_REGEX.test(candidate)) {
    return null;
  } else {
    candidate = safeDecodeURIComponent(candidate);
  }

  if (path.isAbsolute(candidate)) {
    return path.normalize(candidate);
  }

  if (playlistDir) {
    return path.resolve(playlistDir, candidate);
  }

  return null;
};

export const validateAndResolvePlaylistFilePath = (
  filePath: string
): { resolvedPath: string; ext: string } | { errorCode: 'INVALID_PATH' | 'INVALID_EXTENSION' } => {
  if (typeof filePath !== 'string') {
    return { errorCode: 'INVALID_PATH' };
  }

  const trimmed = filePath.trim();
  if (!trimmed || trimmed.includes('\0') || !path.isAbsolute(trimmed)) {
    return { errorCode: 'INVALID_PATH' };
  }

  const resolvedPath = path.resolve(trimmed);
  const ext = path.extname(resolvedPath).toLowerCase();

  if (!ALLOWED_PLAYLIST_EXTENSIONS.has(ext)) {
    return { errorCode: 'INVALID_EXTENSION' };
  }

  return { resolvedPath, ext };
};

type ResolvedSongIds = {
  availableIds: number[];
  unavailablePaths: string[];
  deduplicatedCount: number;
  totalExtracted: number;
  isEmpty: boolean;
};

const validatePlaylistFile = async (
  filePath: string
): Promise<{ fileName: string; resolvedPath: string; textArr: string[] } | null> => {
  const pathCheck = validateAndResolvePlaylistFilePath(filePath);
  if ('errorCode' in pathCheck) {
    if (pathCheck.errorCode === 'INVALID_EXTENSION') {
      logger.warn(
        `Failed to import the playlist because user selected a file with a different extension other than 'm3u8' or 'm3u'.`,
        { filePath }
      );
      sendMessageToRenderer({
        messageCode: 'PLAYLIST_IMPORT_FAILED_DUE_TO_INVALID_FILE_EXTENSION'
      });
    } else {
      logger.warn('Failed to import playlist due to invalid file path.', { filePath });
      sendMessageToRenderer({ messageCode: 'PLAYLIST_IMPORT_FAILED' });
    }
    return null;
  }

  const { resolvedPath } = pathCheck;
  const fileName = path.basename(resolvedPath).replace(/\.m3u8?$/i, '');

  // Reject non-files and oversized files before reading into memory.
  try {
    const stats = await stat(resolvedPath);
    if (!stats.isFile()) {
      logger.warn('Rejected non-file playlist path.', { filePath: resolvedPath });
      sendMessageToRenderer({ messageCode: 'PLAYLIST_IMPORT_FAILED' });
      return null;
    }
    if (stats.size > MAX_PLAYLIST_FILE_SIZE) {
      logger.warn('Rejected oversized playlist file.', {
        filePath: resolvedPath,
        size: stats.size
      });
      sendMessageToRenderer({ messageCode: 'PLAYLIST_IMPORT_FAILED' });
      return null;
    }
  } catch {
    logger.warn('Failed to access playlist file during validation.', { filePath: resolvedPath });
    sendMessageToRenderer({ messageCode: 'PLAYLIST_IMPORT_FAILED' });
    return null;
  }

  const text = await readFile(resolvedPath, 'utf-8');
  const textArr = text.replace(/^\uFEFF/, '').split(/\r?\n/);

  return { fileName, resolvedPath, textArr };
};

const resolveSongIds = async (
  textArr: string[],
  playlistDir?: string
): Promise<ResolvedSongIds> => {
  const nonCommentLines = textArr
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  if (nonCommentLines.length === 0) {
    return {
      availableIds: [],
      unavailablePaths: [],
      deduplicatedCount: 0,
      totalExtracted: 0,
      isEmpty: true
    };
  }

  const songPathsRaw: string[] = [];
  for (const line of nonCommentLines) {
    const resolved = normalizePlaylistEntryPath(line, playlistDir);
    if (resolved && hasSupportedMusicExtension(resolved)) {
      songPathsRaw.push(resolved);
    }
  }

  const seenKeys = new Set<string>();
  const songPaths: string[] = [];
  for (const songPath of songPathsRaw) {
    const key = toPathLookupKey(songPath);
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      songPaths.push(songPath);
    }
  }

  const availableSongs = songPaths.length > 0 ? await getSongsInPathList(songPaths) : [];
  const songsByPath = new Map(
    availableSongs.map((song) => [toPathLookupKey(path.normalize(song.path)), song])
  );

  const availableIds: number[] = [];
  const unavailablePaths: string[] = [];

  for (const songPath of songPaths) {
    const songData = songsByPath.get(toPathLookupKey(songPath));
    if (songData) availableIds.push(Number(songData.id));
    else unavailablePaths.push(songPath);
  }

  return {
    availableIds,
    unavailablePaths,
    deduplicatedCount: songPathsRaw.length - songPaths.length,
    totalExtracted: songPaths.length,
    isEmpty: false
  };
};

const importToFavorites = async (
  songIdNumbers: number[],
  fileName: string,
  unavailableCount: number,
  deduplicatedCount: number
) => {
  try {
    if (songIdNumbers.length > 0) {
      await updateSongReactions(songIdNumbers, 'liked');
      dataUpdateEvent('songs/likes', songIdNumbers);
    }

    logger.info(`Imported ${songIdNumbers.length} songs to Favorites playlist.`, {
      fileName,
      importedCount: songIdNumbers.length,
      unavailableCount,
      deduplicatedCount
    });

    return sendMessageToRenderer({
      messageCode: 'PLAYLIST_IMPORT_SUCCESS',
      data: { name: 'Favorites', count: songIdNumbers.length }
    });
  } catch (error) {
    logger.error('Failed to mark songs as favorite during Favorites import.', { fileName, error });
    return sendMessageToRenderer({ messageCode: 'PLAYLIST_IMPORT_FAILED' });
  }
};

const importToPlaylist = async (songIdNumbers: number[], playlistName: string) => {
  const availablePlaylist = await getPlaylistByName(playlistName);

  if (availablePlaylist) {
    try {
      if (songIdNumbers.length > 0) {
        await linkSongsWithPlaylist(songIdNumbers, availablePlaylist.id);
        dataUpdateEvent('playlists/newSong', songIdNumbers);
      }

      logger.debug(
        `Imported ${songIdNumbers.length} songs to the existing '${availablePlaylist.name}' playlist.`,
        {
          playlistName,
          availSongIdsForPlaylistCount: songIdNumbers.length,
          availablePlaylistName: availablePlaylist.name
        }
      );

      return sendMessageToRenderer({
        messageCode: 'PLAYLIST_IMPORT_TO_EXISTING_PLAYLIST',
        data: { count: songIdNumbers.length, name: availablePlaylist.name }
      });
    } catch (error) {
      logger.error('Failed to import songs to an existing playlist.', { playlistName, error });
      return sendMessageToRenderer({ messageCode: 'PLAYLIST_IMPORT_TO_EXISTING_PLAYLIST_FAILED' });
    }
  }

  const res = await addNewPlaylist(
    playlistName,
    songIdNumbers.map((id) => id.toString())
  );

  if (res.success) {
    logger.info(`Imported '${playlistName}' playlist successfully.`, { fileName: playlistName });
    return sendMessageToRenderer({
      messageCode: 'PLAYLIST_IMPORT_SUCCESS',
      data: { name: playlistName }
    });
  }

  logger.debug('Failed to create a playlist', { res });
  return sendMessageToRenderer({ messageCode: 'PLAYLIST_IMPORT_FAILED' });
};

export const processPlaylistImport = async (filePath: string, targetPlaylistId?: number) => {
  try {
    const validated = await validatePlaylistFile(filePath);
    if (!validated) return;

    const { fileName, resolvedPath, textArr } = validated;
    const playlistDir = path.dirname(resolvedPath);
    const { availableIds, unavailablePaths, deduplicatedCount, totalExtracted, isEmpty } =
      await resolveSongIds(textArr, playlistDir);

    if (unavailablePaths.length > 0) {
      logger.debug(
        `Found ${unavailablePaths.length} songs outside the library when importing a playlist.`,
        { unavailablePaths }
      );
    }

    const isImportingToFavorites =
      targetPlaylistId === SpecialPlaylists.Favorites ||
      fileName.toLowerCase().includes('favorites');

    if (isEmpty) {
      if (isImportingToFavorites) {
        return importToFavorites([], fileName, 0, 0);
      }
      return importToPlaylist([], fileName);
    }

    if (availableIds.length === 0) {
      if (totalExtracted === 0) {
        return sendMessageToRenderer({
          messageCode: 'PLAYLIST_IMPORT_FAILED_DUE_TO_INVALID_FILE_DATA'
        });
      }
      return sendMessageToRenderer({
        messageCode: 'PLAYLIST_IMPORT_FAILED_DUE_TO_SONGS_OUTSIDE_LIBRARY',
        data: { count: unavailablePaths.length }
      });
    }

    if (isImportingToFavorites) {
      return importToFavorites(availableIds, fileName, unavailablePaths.length, deduplicatedCount);
    }

    return importToPlaylist(availableIds, fileName);
  } catch (error) {
    logger.error(`Failed to import the playlist from path.`, { error, filePath });
    return sendMessageToRenderer({ messageCode: 'PLAYLIST_IMPORT_FAILED' });
  }
};

const importPlaylist = async (targetPlaylistId?: number, playlistPath?: string) => {
  try {
    if (playlistPath) {
      return processPlaylistImport(playlistPath, targetPlaylistId);
    }

    const destinations = await showOpenDialog(DEFAULT_IMPORT_DIALOG_OPTIONS);

    if (destinations && destinations.length > 0) {
      for (const filePath of destinations) {
        await processPlaylistImport(filePath, targetPlaylistId);
      }
    } else {
      logger.warn(`Failed to import a playlist because user didn't select a file.`);
      sendMessageToRenderer({ messageCode: 'DESTINATION_NOT_SELECTED' });
    }
  } catch (error) {
    logger.error(`Failed to import the playlist.`, { error });
    sendMessageToRenderer({ messageCode: 'PLAYLIST_IMPORT_FAILED' });
  }
};

export default importPlaylist;
