import path from 'path';

import getBlacklistData from '@main/core/getBlacklistData';
import { checkpointDatabase } from '@main/db/db';
import { ensureFolderHierarchy, getRootFolders } from '@main/db/queries/folders';
import {
  dismissUnparsableSong,
  getUnparsableSongs,
  removeUnparsableSongByPath
} from '@main/db/queries/unparsableSongs';
import { app, BrowserWindow, ipcMain, powerMonitor, shell } from 'electron';

import addArtworkToAPlaylist from './core/addArtworkToAPlaylist';
import addSongsFromFolderStructures from './core/addMusicFolder';
import addNewPlaylist from './core/addNewPlaylist';
import addSongsToPlaylist from './core/addSongsToPlaylist';
import audioEngine from './core/audioEngine';
import blacklistFolders from './core/blacklistFolders';
import blacklistSongs from './core/blacklistSongs';
import changeAppTheme from './core/changeAppTheme';
import checkForNewSongs from './core/checkForNewSongs';
import checkForStartUpSongs from './core/checkForStartUpSongs';
import clearSearchHistoryResults from './core/clearSeachHistoryResults';
import clearSongHistory from './core/clearSongHistory';
import deleteSongsFromSystem from './core/deleteSongsFromSystem';
import exportAppData from './core/exportAppData';
import exportPlaylist from './core/exportPlaylist';
import fetchAlbumData from './core/fetchAlbumData';
import fetchArtistData from './core/fetchArtistData';
import { getAllFavoriteSongs } from './core/getAllFavoriteSongs';
import { getAllHistorySongs } from './core/getAllHistorySongs';
import getAllSongs from './core/getAllSongs';
import getArtistInfoFromNet from './core/getArtistInfoFromNet';
import getArtworksForMultipleArtworksCover from './core/getArtworksForMultipleArtworksCover';
import { getArtistDuplicates } from './core/getDuplicates';
import { getFolderStructures } from './core/getFolderStructures';
import getGenresInfo from './core/getGenresInfo';
import { getListeningData } from './core/getListeningData';
import getMusicFolderData from './core/getMusicFolderData';
import getSongInfo from './core/getSongInfo';
import getSongLyrics from './core/getSongLyrics';
import getStorageUsage from './core/getStorageUsage';
import importAppData from './core/importAppData';
import importPlaylist, { processPlaylistImport } from './core/importPlaylist';
import removeMusicFolder from './core/removeMusicFolder';
import removePlaylists from './core/removePlaylists';
import removeSongFromPlaylist from './core/removeSongFromPlaylist';
import renameAPlaylist from './core/renameAPlaylist';
import reorderPlaylistSongs from './core/reorderPlaylistSongs';
import { resolveArtistDuplicates } from './core/resolveDuplicates';
import resolveFeaturingArtists from './core/resolveFeaturingArtists';
import { resolveSeparateArtists } from './core/resolveSeparateArtists';
import restoreBlacklistedFolders from './core/restoreBlacklistedFolder';
import restoreBlacklistedSongs from './core/restoreBlacklistedSongs';
import saveArtworkToSystem from './core/saveArtworkToSystem';
import { saveLyricsToLrcFileWithDialog } from './core/saveLyricsToLrcFile';
import sendAudioData from './core/sendAudioData';
import sendAudioDataFromPath from './core/sendAudioDataFromPath';
import sendPlaylistData from './core/sendPlaylistData';
import sendSongID3Tags from './core/sendSongMetadata';
import setSongReaction from './core/setSongReaction';
import toggleBlacklistFolders from './core/toggleBlacklistFolders';
import toggleLikeArtists from './core/toggleLikeArtists';
import updateSongListeningData from './core/updateSongListeningData';
import {
  addIgnoredArtist,
  addIgnoredDuplicate,
  addIgnoredFeaturingArtist,
  getIgnoredArtists,
  getIgnoredDuplicateMetadata,
  getIgnoredFeaturingArtists,
  removeIgnoredArtist,
  removeIgnoredFeaturingArtist
} from './db/queries/ignoredItems';
import { getDatabaseMetrics } from './db/queries/other';
import { getUserSettings, saveUserSettings } from './db/queries/settings';
import {
  getUserKeyboardShortcuts,
  saveUserKeyboardShortcuts,
  getUserEqualizerPreset,
  saveUserEqualizerPreset
} from './db/queries/userPreferences';
import { isPathInside } from './fs/folderPathUtils';
import { removeDefaultAppProtocolFromFilePath } from './fs/resolveFilePaths';
import logger, { logFilePath, toggleVerboseLogs } from './logger';
import {
  allowScreenSleeping,
  changePlayerType,
  dataUpdateEvent,
  getFolderLocation,
  getImagefileLocation,
  getRendererLogs,
  IS_DEVELOPMENT,
  resetApp,
  restartApp,
  restartRenderer,
  revealSongInFileExplorer,
  sendMessageToRenderer,
  setWindowButtonVisibility,
  stopScreenSleeping,
  toggleAutoLaunch,
  toggleMiniPlayerAlwaysOnTop,
  toggleOnBatteryPower,
  updateHideWindowOnClose,
  updateTraySingleClickBehavior
} from './main';
import { clearDiscordRpcActivity } from './other/discordRPC';
import { generatePalettes } from './other/generatePalette';
import {
  connectListenBrainz,
  disconnectListenBrainz,
  getListenBrainzSessionStatus
} from './other/listenBrainz/auth';
import { flushListenBrainzQueue } from './other/listenBrainz/flushQueue';
import {
  getAlbumOnlineInfoFromListenBrainz,
  getSimilarTracksFromListenBrainz
} from './other/listenBrainz/getOnlineInfo';
import { tryToParseSong } from './parseSong/parseSong';
import reParseSong from './parseSong/reParseSong';
import { playbackService } from './playback';
import {
  analyzeAndIndexSingleSong,
  getFeatureIndexingStatus,
  getSongAudioFeatures,
  pauseBackgroundFeatureIndexer,
  resumeBackgroundFeatureIndexer,
  setFeatureIndexingFastMode,
  reindexAudioFeatures
} from './recommendations/featureIndexer';
import {
  getPersonalizedRecommendations,
  getSimilarSongsForTrack,
  getSongRadioQueue
} from './recommendations/recommendationEngine';
import saveLyricsToSong from './saveLyricsToSong';
import search from './search';
import checkForUpdates, {
  downloadAppUpdate,
  getAppUpdateStatus,
  quitAndInstallAppUpdate
} from './update';
import updateSongId3Tags, { isMetadataUpdatesPending } from './updateSong/updateSongId3Tags';
import convertLyricsToPinyin from './utils/convertToPinyin';
import convertLyricsToRomaja from './utils/convertToRomaja';
import {
  fetchSongMetadataFromInternet,
  searchSongMetadataResultsInInternet
} from './utils/fetchSongMetadataFromInternet';
import { getQueueInfo } from './utils/getQueueInfo';
import getTranslatedLyrics from './utils/getTranslatedLyrics';
import resetLyrics from './utils/resetLyrics';
import romanizeLyrics from './utils/romanizeLyrics';

/**
 * Registers Electron IPC listeners and main-window event handlers for the provided window.
 *
 * Sets up a wide set of ipcMain.on and ipcMain.handle endpoints and wires mainWindow focus/blur and
 * fullscreen events. All listeners that interact with the window are registered only when
 * `mainWindow` is truthy.
 *
 * @param mainWindow - The BrowserWindow to wire IPC and window events to; if falsy, no listeners
 *   are registered.
 * @param abortSignal - AbortSignal forwarded to handlers that may cancel long-running actions
 *   (e.g., deleting songs).
 */
export function initializeIPC(mainWindow: BrowserWindow, abortSignal: AbortSignal) {
  if (mainWindow) {
    ipcMain.on('app/close', () => app.quit());

    ipcMain.on('app/minimize', () => mainWindow.minimize());

    ipcMain.on('app/toggleMaximize', () => {
      if (mainWindow.isFullScreen()) {
        mainWindow.setFullScreen(false);
        return;
      }
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    });

    ipcMain.on('app/setWindowButtonVisibility', (_, visible: boolean) =>
      setWindowButtonVisibility(visible)
    );

    ipcMain.on('app/hide', () => mainWindow.hide());

    ipcMain.on('app/show', () => mainWindow.show());

    ipcMain.on('app/changeAppTheme', (_, theme?: AppTheme) => changeAppTheme(theme));

    ipcMain.on('app/stopScreenSleeping', stopScreenSleeping);
    ipcMain.on('app/allowScreenSleeping', allowScreenSleeping);

    ipcMain.handle('app/checkForStartUpSongs', () => checkForStartUpSongs());

    mainWindow.on('focus', () => {
      mainWindow.webContents.send('app/focused');
      mainWindow.flashFrame(false);
    });
    mainWindow.on('blur', () => mainWindow.webContents.send('app/blurred'));

    mainWindow.on('enter-full-screen', () => {
      logger.debug('Entered full screen');
      mainWindow.webContents.send('app/enteredFullscreen');
    });
    mainWindow.on('leave-full-screen', () => {
      logger.debug('Left full screen');
      mainWindow.webContents.send('app/leftFullscreen');
    });
    powerMonitor.addListener('on-ac', toggleOnBatteryPower);
    powerMonitor.addListener('on-battery', toggleOnBatteryPower);
    powerMonitor.addListener('suspend', () => {
      logger.info('System is suspending. Pausing audio playback...');
      void playbackService.togglePlayback(false);
      void checkpointDatabase();
    });

    // ipcMain.on('app/getSongPosition', (_, position: number) =>
    //   saveUserData('currentSong.stoppedPosition', position)
    // );

    ipcMain.handle('app/addSongsFromFolderStructures', (_, structures: FolderStructure[]) =>
      addSongsFromFolderStructures(structures)
    );

    ipcMain.handle('app/getSong', (_, id: number, recordHistory = true) =>
      sendAudioData(id, recordHistory)
    );

    ipcMain.handle('app/getSongFromUnknownSource', (_, songPath: string) =>
      sendAudioDataFromPath(songPath)
    );

    ipcMain.handle('app/setSongReaction', (_, songIds: number[], reaction?: SongReaction) =>
      setSongReaction(songIds, reaction)
    );

    ipcMain.handle('app/toggleLikeArtists', (_, artistIds: number[], likeArtist?: boolean) =>
      toggleLikeArtists(artistIds, likeArtist)
    );

    ipcMain.handle(
      'app/getAllSongs',
      (
        _,
        sortType?: SongSortTypes,
        filterType?: SongFilterTypes,
        paginatingData?: PaginatingData
      ) => getAllSongs(sortType, filterType, paginatingData)
    );

    ipcMain.handle(
      'app/getAllHistorySongs',
      (_, sortType?: SongSortTypes, paginatingData?: PaginatingData) =>
        getAllHistorySongs(sortType, paginatingData)
    );

    ipcMain.handle(
      'app/getAllFavoriteSongs',
      (_, sortType?: SongSortTypes, paginatingData?: PaginatingData) =>
        getAllFavoriteSongs(sortType, paginatingData)
    );

    // ipcMain.handle('app/saveUserData', (_, dataType: UserDataTypes, data: string) =>
    //   saveUserData(dataType, data)
    // );
    ipcMain.handle('app/saveUserSettings', (_, settings: UserSettingsUpdate) => {
      if (typeof settings.hideWindowOnClose === 'boolean') {
        updateHideWindowOnClose(settings.hideWindowOnClose);
      }
      if (settings.enableDiscordRPC === false) {
        void clearDiscordRpcActivity(true);
      }
      if (typeof settings.saveVerboseLogs === 'boolean') {
        toggleVerboseLogs(settings.saveVerboseLogs);
      }
      return saveUserSettings(settings);
    });

    ipcMain.handle('app/updateTraySingleClickBehavior', (_, enable: boolean) =>
      updateTraySingleClickBehavior(enable)
    );

    // AI & Multi-Horizon Recommendation Handlers
    ipcMain.handle(
      'app/recommendations/getPersonalized',
      (_, options?: { limit?: number; sessionSeedSongIds?: number[] }) =>
        getPersonalizedRecommendations(options)
    );

    ipcMain.handle(
      'app/recommendations/getSimilarSongsForTrack',
      (_, songId: number, limit?: number) => getSimilarSongsForTrack(songId, limit)
    );

    ipcMain.handle(
      'app/recommendations/getSongRadioQueue',
      (_, seedSongId: number, queueLength?: number) => getSongRadioQueue(seedSongId, queueLength)
    );

    ipcMain.handle('app/recommendations/getIndexingStatus', () => getFeatureIndexingStatus());

    ipcMain.handle('app/recommendations/pauseIndexing', () => pauseBackgroundFeatureIndexer());

    ipcMain.handle('app/recommendations/resumeIndexing', () => resumeBackgroundFeatureIndexer());

    ipcMain.handle('app/recommendations/setFastIndexing', (_, enabled: boolean) =>
      setFeatureIndexingFastMode(Boolean(enabled))
    );

    ipcMain.handle('app/recommendations/reindex', (_, mode: 'missing' | 'all') =>
      reindexAudioFeatures(mode)
    );

    ipcMain.handle('app/recommendations/getSongFeatures', (_, songId: number) =>
      getSongAudioFeatures(songId)
    );

    ipcMain.handle('app/recommendations/analyzeSong', (_, songId: number) =>
      analyzeAndIndexSingleSong(songId)
    );

    ipcMain.handle('app/toggleSmartAutoPlay', async (_, enable?: boolean) => {
      const current = await getUserSettings();
      const updated = enable !== undefined ? enable : !current.enableSmartAutoPlay;
      await saveUserSettings({ enableSmartAutoPlay: updated });
      void playbackService.refreshNextTrackPreload();
      return updated;
    });

    // User Keyboard Shortcuts Handlers
    ipcMain.handle('app/getUserKeyboardShortcuts', async () => {
      const shortcuts = await getUserKeyboardShortcuts();
      return shortcuts.shortcuts;
    });

    ipcMain.handle('app/saveUserKeyboardShortcuts', (_, shortcuts: ShortcutOverrides) =>
      saveUserKeyboardShortcuts(shortcuts)
    );

    // User Equalizer Preset Handlers
    ipcMain.handle('app/getUserEqualizerPreset', async () => {
      const preset = await getUserEqualizerPreset();
      return preset;
    });

    ipcMain.handle(
      'app/saveUserEqualizerPreset',
      (
        _,
        presetData: {
          presetName?: string;
          frequencyBands?: number[];
          preAmpValue?: number;
          isEnabled?: boolean;
        }
      ) => saveUserEqualizerPreset(presetData)
    );

    // Ignored Items Handlers
    ipcMain.handle('app/getIgnoredArtists', async () => {
      const ignored = await getIgnoredArtists();
      return ignored.map((item) => item.artistId);
    });

    ipcMain.handle('app/addIgnoredArtist', (_, artistId: number) => addIgnoredArtist(artistId));

    ipcMain.handle('app/removeIgnoredArtist', (_, artistId: number) =>
      removeIgnoredArtist(artistId)
    );

    ipcMain.handle('app/getIgnoredFeaturingArtists', async () => {
      const ignored = await getIgnoredFeaturingArtists();
      return ignored.map((item) => item.artistId);
    });

    ipcMain.handle('app/addIgnoredFeaturingArtist', (_, artistId: number) =>
      addIgnoredFeaturingArtist(artistId)
    );

    ipcMain.handle('app/removeIgnoredFeaturingArtist', (_, artistId: number) =>
      removeIgnoredFeaturingArtist(artistId)
    );

    ipcMain.handle('app/getIgnoredDuplicateMetadata', () => getIgnoredDuplicateMetadata());

    ipcMain.handle('app/addIgnoredDuplicate', (_, duplicateGroupId: string, songId: number) =>
      addIgnoredDuplicate(duplicateGroupId, songId)
    );

    ipcMain.handle('app/getStorageUsage', () => getStorageUsage());
    ipcMain.handle('app/getDatabaseMetrics', () => getDatabaseMetrics());

    ipcMain.handle('app/getUserData', async () => {
      const settings = await getUserSettings();
      const { listenBrainzToken: _token, ...safeSettings } = settings;
      return safeSettings;
    });
    ipcMain.handle('app/getUserSettings', async () => await getUserSettings());

    ipcMain.handle(
      'app/search',
      (
        _,
        searchFilters: SearchFilters,
        value: string,
        updateSearchHistory?: boolean,
        isSimilaritySearchEnabled?: boolean
      ) => search(searchFilters, value, updateSearchHistory, isSimilaritySearchEnabled)
    );

    ipcMain.handle(
      'app/getSongLyrics',
      (
        _,
        trackInfo: LyricsRequestTrackInfo,
        lyricsType?: LyricsTypes,
        lyricsRequestType?: LyricsRequestTypes,
        saveLyricsAutomatically?: AutomaticallySaveLyricsTypes
      ) => getSongLyrics(trackInfo, lyricsType, lyricsRequestType, saveLyricsAutomatically)
    );

    ipcMain.handle('app/getTranslatedLyrics', (_, languageCode: LanguageCodes) =>
      getTranslatedLyrics(languageCode as string)
    );

    ipcMain.handle('app/romanizeLyrics', async () => await romanizeLyrics());

    ipcMain.handle('app/convertLyricsToPinyin', () => convertLyricsToPinyin());

    ipcMain.handle('app/convertLyricsToRomaja', () => convertLyricsToRomaja());

    ipcMain.handle('app/resetLyrics', () => resetLyrics());

    ipcMain.handle('app/saveLyricsToSong', (_, songPath: string, lyrics: SongLyrics) =>
      saveLyricsToSong(songPath, lyrics)
    );

    ipcMain.handle('app/saveLyricsToLrcFile', (_, songPath: string, lyrics: SongLyrics) =>
      saveLyricsToLrcFileWithDialog(songPath, lyrics)
    );

    ipcMain.handle(
      'app/getSongInfo',
      (
        _,
        songIds: number[],
        sortType?: SongSortTypes,
        filterType?: SongFilterTypes,
        limit?: number,
        preserveIdOrder = false
      ) => getSongInfo(songIds, sortType, filterType, limit, preserveIdOrder)
    );

    ipcMain.handle('app/getSongListeningData', (_, songIds: number[]) => getListeningData(songIds));

    ipcMain.handle(
      'app/updateSongListeningData',
      (
        _: unknown,
        songId: number,
        dataType: ListeningDataEvents,
        value: number,
        chosenByUser?: boolean
      ) => updateSongListeningData(songId, dataType, value, chosenByUser)
    );

    ipcMain.handle('app/generatePalettes', generatePalettes);

    ipcMain.handle('app/getArtistArtworks', (_, artistId: number) =>
      getArtistInfoFromNet(artistId)
    );

    ipcMain.handle(
      'app/searchSongMetadataResultsInInternet',
      (_, songTitle: string, songArtists: string[]) =>
        searchSongMetadataResultsInInternet(songTitle, songArtists)
    );

    ipcMain.handle(
      'app/fetchSongMetadataFromInternet',
      (_, source: SongMetadataSource, sourceId: string) =>
        fetchSongMetadataFromInternet(source, sourceId)
    );

    ipcMain.handle(
      'app/getArtistData',
      (
        _,
        artistIdsOrNames?: string[],
        sortType?: ArtistSortTypes,
        filterType?: ArtistFilterTypes,
        start?: number,
        end?: number,
        limit?: number
      ) => fetchArtistData(artistIdsOrNames, sortType, filterType, start, end, limit)
    );

    ipcMain.handle(
      'app/getGenresData',
      (_, genreNamesOrIds?: string[], sortType?: GenreSortTypes, start?: number, end?: number) =>
        getGenresInfo(genreNamesOrIds, sortType, start, end)
    );

    ipcMain.handle(
      'app/getAlbumData',
      (_, albumTitlesOrIds?: string[], sortType?: AlbumSortTypes, start?: number, end?: number) =>
        fetchAlbumData(albumTitlesOrIds, sortType, start, end)
    );

    ipcMain.handle(
      'app/getPlaylistData',
      (_, playlistIds?: string[], sortType?: AlbumSortTypes, start?: number, end?: number) =>
        sendPlaylistData(playlistIds, sortType, start, end)
    );

    ipcMain.handle('app/getArtistDuplicates', (_, artistName: string) =>
      getArtistDuplicates(artistName)
    );

    ipcMain.handle(
      'app/resolveArtistDuplicates',
      (_, selectedArtistId: number, duplicateIds: number[]) =>
        resolveArtistDuplicates(selectedArtistId, duplicateIds)
    );

    ipcMain.handle(
      'app/resolveSeparateArtists',
      (_, separateArtistId: number, separateArtistNames: string[]) =>
        resolveSeparateArtists(separateArtistId, separateArtistNames)
    );

    ipcMain.handle(
      'app/resolveFeaturingArtists',
      (_, songId: number, featArtistNames: string[], removeFeatInfoInTitle?: boolean) =>
        resolveFeaturingArtists(songId, featArtistNames, removeFeatInfoInTitle)
    );

    ipcMain.handle('app/getQueueInfo', (_, queueType: QueueTypes, id: string) =>
      getQueueInfo(queueType, id)
    );

    ipcMain.handle(
      'app/addNewPlaylist',
      (_, playlistName: string, songIds?: string[], artworkPath?: string) =>
        addNewPlaylist(playlistName, songIds, artworkPath)
    );

    ipcMain.handle('app/removePlaylists', (_, playlistIds: number[]) =>
      removePlaylists(playlistIds)
    );

    ipcMain.handle('app/addSongsToPlaylist', (_, playlistId: number, songIds: number[]) =>
      addSongsToPlaylist(playlistId, songIds)
    );

    ipcMain.handle('app/removeSongFromPlaylist', (_, playlistId: number, songId: number) =>
      removeSongFromPlaylist(playlistId, songId)
    );

    ipcMain.handle('app/reorderPlaylistSongs', (_, playlistId: number, orderedSongIds: number[]) =>
      reorderPlaylistSongs(playlistId, orderedSongIds)
    );

    ipcMain.handle('app/addArtworkToAPlaylist', (_, playlistId: number, artworkPath: string) =>
      addArtworkToAPlaylist(playlistId, artworkPath)
    );

    ipcMain.handle('app/renameAPlaylist', (_, playlistId: number, newName: string) =>
      renameAPlaylist(playlistId, newName)
    );

    ipcMain.handle('app/clearSongHistory', () => clearSongHistory());

    ipcMain.handle(
      'app/deleteSongsFromSystem',
      (_, absoluteFilePaths: string[], isPermanentDelete: boolean) =>
        deleteSongsFromSystem(absoluteFilePaths, abortSignal, isPermanentDelete)
    );

    ipcMain.handle('app/resyncSongsLibrary', async () => {
      await checkForNewSongs();
      sendMessageToRenderer({ messageCode: 'RESYNC_SUCCESSFUL' });
    });

    const retrySingleUnparsableSong = async (songPath: string): Promise<boolean> => {
      try {
        const roots = await getRootFolders();
        const matchingRoot = roots.find((root) => isPathInside(songPath, root.path));
        const folder = matchingRoot
          ? await ensureFolderHierarchy(path.dirname(songPath), matchingRoot.path)
          : undefined;
        await tryToParseSong(songPath, folder?.id, false, true, false);
        return true;
      } catch {
        return false;
      }
    };

    ipcMain.handle('app/getUnparsableSongs', () => getUnparsableSongs());

    ipcMain.handle('app/retryUnparsableSong', (_, songPath: string) =>
      retrySingleUnparsableSong(songPath)
    );

    ipcMain.handle('app/retryAllUnparsableSongs', async () => {
      const songsToRetry = await getUnparsableSongs();
      let succeeded = 0;
      let failed = 0;
      for (const song of songsToRetry) {
        const ok = await retrySingleUnparsableSong(song.path);
        if (ok) succeeded += 1;
        else failed += 1;
      }
      return { succeeded, failed };
    });

    ipcMain.handle('app/dismissUnparsableSong', async (_, id: number) => {
      const updated = await dismissUnparsableSong(id);
      if (updated) dataUpdateEvent('songs/unparsableSongs');
      return updated;
    });

    ipcMain.on('app/revealUnparsableSongInFileExplorer', (_, songPath: string) => {
      shell.showItemInFolder(songPath);
    });

    ipcMain.handle('app/deleteUnparsableSongFromSystem', async (_, songPath: string) => {
      try {
        await shell.trashItem(songPath);
        await removeUnparsableSongByPath(songPath);
        dataUpdateEvent('songs/unparsableSongs');
        return { success: true };
      } catch (error) {
        logger.error('Failed to delete unparsable song from system.', { error, songPath });
        return {
          success: false,
          message: error instanceof Error ? error.message : 'Failed to delete file'
        };
      }
    });

    ipcMain.handle('app/getBlacklistData', getBlacklistData);

    ipcMain.handle('app/blacklistSongs', (_, songIds: number[]) => blacklistSongs(songIds));

    ipcMain.handle('app/restoreBlacklistedSongs', (_, songIds: number[]) =>
      restoreBlacklistedSongs(songIds)
    );

    ipcMain.handle(
      'app/updateSongId3Tags',
      (_, songIdOrPath: string, tags: SongTags, sendUpdatedData?: boolean, isKnownSource = true) =>
        updateSongId3Tags(songIdOrPath, tags, sendUpdatedData, isKnownSource)
    );

    ipcMain.handle('app/getImgFileLocation', getImagefileLocation);

    ipcMain.handle('app/getFolderLocation', getFolderLocation);

    ipcMain.handle('app/getSongId3Tags', (_, songId: number, isKnownSource = true) =>
      sendSongID3Tags(songId, isKnownSource)
    );

    ipcMain.handle('app/clearSearchHistory', (_, searchText?: string[]) =>
      clearSearchHistoryResults(searchText)
    );

    ipcMain.handle('app/getFolderStructures', () => getFolderStructures());

    ipcMain.handle('app/reParseSong', (_, songPath: string) => reParseSong(songPath));

    ipcMain.on('app/resetApp', () => resetApp(!IS_DEVELOPMENT));

    ipcMain.on('app/openLogFile', () => shell.openPath(logFilePath));

    ipcMain.on('app/revealSongInFileExplorer', (_, songId: number) =>
      revealSongInFileExplorer(songId)
    );

    ipcMain.on('app/revealFolderInFileExplorer', (_, folderPath: string) =>
      shell.showItemInFolder(folderPath)
    );

    ipcMain.on('app/saveArtworkToSystem', (_, artworkPath: string, saveName?: string) =>
      saveArtworkToSystem(artworkPath, saveName)
    );

    ipcMain.on('app/openInBrowser', (_, url: string) => shell.openExternal(url));

    ipcMain.handle('app/exportAppData', () => exportAppData());

    ipcMain.handle('app/exportPlaylist', (_, playlistId: number) => exportPlaylist(playlistId));

    ipcMain.handle('app/importAppData', importAppData);

    ipcMain.handle('app/importPlaylist', (_, targetPlaylistId?: number) =>
      importPlaylist(targetPlaylistId)
    );

    ipcMain.handle(
      'app/importPlaylistFromPath',
      async (_, filePath: unknown, targetPlaylistId?: unknown) => {
        if (typeof filePath !== 'string' || !filePath.trim()) {
          logger.warn('Invalid filePath received in app/importPlaylistFromPath', { filePath });
          return { success: false as const, code: 'INVALID_PATH' as const };
        }

        if (
          targetPlaylistId !== undefined &&
          (typeof targetPlaylistId !== 'number' || !Number.isSafeInteger(targetPlaylistId))
        ) {
          logger.warn('Invalid targetPlaylistId received in app/importPlaylistFromPath', {
            targetPlaylistId
          });
          return { success: false as const, code: 'INVALID_TARGET_PLAYLIST' as const };
        }

        await processPlaylistImport(filePath, targetPlaylistId as number | undefined);
        return { success: true as const };
      }
    );

    ipcMain.handle(
      'app/getRendererLogs',
      (
        _: unknown,
        mes: string | Error,
        data?: Record<string, unknown>,
        logToConsoleType: LogMessageTypes = 'INFO',
        forceWindowRestart = false,
        forceMainRestart = false
      ) => getRendererLogs(mes, data, logToConsoleType, forceWindowRestart, forceMainRestart)
    );

    ipcMain.handle('app/removeAMusicFolder', (_, absolutePath: string) =>
      removeMusicFolder(absolutePath)
    );

    ipcMain.handle('app/changePlayerType', (_, type: PlayerTypes) => changePlayerType(type));

    ipcMain.handle('app/toggleMiniPlayerAlwaysOnTop', (_, isMiniPlayerAlwaysOnTop: boolean) =>
      toggleMiniPlayerAlwaysOnTop(isMiniPlayerAlwaysOnTop)
    );

    ipcMain.handle('app/toggleAutoLaunch', (_, autoLaunchState: boolean) =>
      toggleAutoLaunch(autoLaunchState)
    );

    ipcMain.handle('app/getFolderData', (_, folderPaths?: string[], sortType?: FolderSortTypes) =>
      getMusicFolderData(folderPaths, sortType)
    );

    ipcMain.handle('app/isMetadataUpdatesPending', (_, songPath: string) =>
      isMetadataUpdatesPending(removeDefaultAppProtocolFromFilePath(songPath))
    );

    ipcMain.handle('app/blacklistFolders', (_, folderPaths: string[]) =>
      blacklistFolders(folderPaths)
    );

    ipcMain.handle('app/restoreBlacklistedFolders', (_, folderPaths: string[]) =>
      restoreBlacklistedFolders(folderPaths)
    );

    ipcMain.handle(
      'app/toggleBlacklistedFolders',
      (_, folderPaths: string[], isBlacklistFolder?: boolean) =>
        toggleBlacklistFolders(folderPaths, isBlacklistFolder)
    );

    ipcMain.on('app/networkStatusChange', (_: unknown, isConnected: boolean) => {
      logger.info(
        isConnected
          ? `App connected to the internet successfully`
          : `App disconnected from the internet`
      );
      if (isConnected) void flushListenBrainzQueue();
    });

    ipcMain.handle(
      'app/listenBrainz/connect',
      async (_, token: string, serverUrl?: string | null) => {
        const res = await connectListenBrainz(token, serverUrl);
        if (res.success) void flushListenBrainzQueue();
        return res;
      }
    );

    ipcMain.handle('app/listenBrainz/disconnect', () => disconnectListenBrainz());

    ipcMain.handle('app/listenBrainz/getSessionStatus', () => getListenBrainzSessionStatus());

    ipcMain.handle('app/listenBrainz/flushQueue', () => flushListenBrainzQueue());

    ipcMain.handle('app/listenBrainz/getOnlineAlbumInfo', (_, albumId: number) =>
      getAlbumOnlineInfoFromListenBrainz(albumId)
    );

    ipcMain.handle('app/listenBrainz/getSimilarTracks', (_, songId: number) =>
      getSimilarTracksFromListenBrainz(songId)
    );

    ipcMain.handle('app/getArtworksForMultipleArtworksCover', (_, songIds: number[]) =>
      getArtworksForMultipleArtworksCover(songIds)
    );

    ipcMain.on('app/openDevTools', () => {
      logger.info('User requested for devtools.');
      mainWindow.webContents.openDevTools({
        mode: 'detach',
        activate: true
      });
    });

    ipcMain.on('app/restartRenderer', (_: unknown, reason: string) => {
      logger.info(`Renderer requested a renderer refresh.`, { reason });
      restartRenderer();
    });

    ipcMain.on('app/restartApp', (_: unknown, reason: string) => restartApp(reason));

    // ? / / / / / / / / /  PLAYBACK SERVICE IPC  / / / / / / / / / / / /
    ipcMain.handle('app/playback/getState', async () => {
      await playbackService.whenReady();
      return playbackService.getStateSnapshot();
    });
    ipcMain.handle('app/playback/getQueue', async () => {
      await playbackService.whenReady();
      return playbackService.getQueueSnapshot();
    });
    ipcMain.handle(
      'app/playback/playSong',
      (_, songId: number, autoPlay = true, chosenByUser = true) =>
        playbackService.playSong(songId, autoPlay, chosenByUser)
    );
    ipcMain.handle('app/playback/playUnknownSource', (_, filePath: string, autoPlay = true) =>
      playbackService.playUnknownSource(filePath, autoPlay)
    );
    ipcMain.handle('app/playback/togglePlayPause', (_, forcePlay?: boolean) =>
      playbackService.togglePlayback(forcePlay)
    );
    ipcMain.handle('app/playback/play', () => playbackService.play());
    ipcMain.handle('app/playback/pause', () => playbackService.pause());
    ipcMain.handle('app/playback/stop', () => playbackService.stop());
    ipcMain.handle('app/playback/seek', (_, positionSecs: number) =>
      playbackService.seek(positionSecs)
    );
    ipcMain.handle('app/playback/skipNext', (_, reason?: SongSkipReason) =>
      playbackService.skipForward(reason)
    );
    ipcMain.handle('app/playback/skipPrevious', () => playbackService.skipBackward());
    ipcMain.handle('app/playback/setVolume', (_, volume: number) =>
      playbackService.setVolume(volume)
    );
    ipcMain.handle('app/playback/toggleMute', (_, forceMuted?: boolean) =>
      playbackService.toggleMute(forceMuted)
    );
    ipcMain.handle('app/playback/setRepeatMode', (_, mode?: RepeatTypes) =>
      playbackService.setRepeatMode(mode)
    );
    ipcMain.handle('app/playback/toggleShuffle', (_, forceShuffling?: boolean) =>
      playbackService.toggleShuffle(forceShuffling)
    );
    ipcMain.handle('app/playback/setPlaybackRate', (_, rate: number) =>
      playbackService.setPlaybackRate(rate)
    );
    ipcMain.handle('app/playback/setAudioDevice', (_, deviceName: string) =>
      playbackService.setAudioDevice(deviceName)
    );
    ipcMain.handle('app/playback/listDevices', () => playbackService.listAudioDevices());
    ipcMain.handle('app/playback/getDefaultDevice', () => playbackService.getDefaultAudioDevice());
    ipcMain.handle(
      'app/playback/setEqualizer',
      (_, gains: number[], presetName?: string, preAmpValue?: number) =>
        playbackService.setEqualizer(gains, presetName, preAmpValue)
    );
    ipcMain.handle(
      'app/playback/createQueue',
      (
        _,
        songIds: number[],
        queueType: QueueTypes,
        isShuffle?: boolean,
        queueId?: string | number,
        startPlaying?: boolean
      ) => playbackService.createQueue(songIds, queueType, isShuffle, queueId, startPlaying)
    );
    ipcMain.handle('app/playback/addToQueue', (_, songIds: number[]) =>
      playbackService.addToQueue(songIds)
    );
    ipcMain.handle('app/playback/insertNext', (_, songIds: number[]) =>
      playbackService.insertNext(songIds)
    );
    ipcMain.handle('app/playback/removeFromQueue', (_, position: number) =>
      playbackService.removeFromQueue(position)
    );
    ipcMain.handle('app/playback/reorderQueue', (_, fromIndex: number, toIndex: number) =>
      playbackService.reorderQueue(fromIndex, toIndex)
    );
    ipcMain.handle('app/playback/clearQueue', () => playbackService.clearQueue());
    ipcMain.handle('app/playback/jumpToQueueIndex', (_, position: number, autoPlay = true) =>
      playbackService.jumpToQueueIndex(position, autoPlay)
    );
    ipcMain.handle('app/playback/updateCurrentSongReaction', (_, reaction: SongReaction) =>
      playbackService.updateCurrentSongReaction(reaction)
    );
    ipcMain.handle('app/playback/skipNextIfAvailable', () =>
      playbackService.skipForwardIfNextAvailable()
    );

    ipcMain.handle('app/getAppUpdateStatus', () => getAppUpdateStatus());
    ipcMain.handle('app/checkForUpdates', async (_, options?: { isManual?: boolean }) =>
      checkForUpdates(options)
    );
    ipcMain.handle('app/downloadUpdate', async () => downloadAppUpdate());
    ipcMain.handle('app/quitAndInstallUpdate', () => quitAndInstallAppUpdate());

    audioEngine.initLogger((record) => {
      if (!record || typeof record !== 'object' || !record.level) return;
      const { level, message, target } = record;
      const meta = { process: 'AUDIO_ENGINE', target };
      switch (level) {
        case 'error':
          logger.error(message, meta);
          break;
        case 'warn':
          logger.warn(message, meta);
          break;
        case 'debug':
        case 'trace':
          logger.debug(message, meta);
          break;
        default:
          logger.info(message, meta);
          break;
      }
    });
  }
}
