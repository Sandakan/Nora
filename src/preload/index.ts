import { contextBridge, ipcRenderer, webUtils } from 'electron';

import type {
  PlaybackErrorEvent,
  PlaybackPositionTick,
  PlaybackStateSnapshot,
  QueueStateSnapshot
} from '../main/playback/types';

const properties = {
  isInDevelopment: process.env.NODE_ENV === 'development' || process.env.DEBUG_PROD === 'true',
  commandLineArgs: process.argv,
  platform: process.platform
};

const windowControls = {
  minimizeApp: (): void => ipcRenderer.send('app/minimize'),
  toggleMaximizeApp: (): void => ipcRenderer.send('app/toggleMaximize'),
  closeApp: (): void => ipcRenderer.send('app/close'),
  hideApp: (): void => ipcRenderer.send('app/hide'),
  showApp: (): void => ipcRenderer.send('app/show'),
  changePlayerType: (type: PlayerTypes): Promise<void> =>
    ipcRenderer.invoke('app/changePlayerType', type),
  setWindowButtonVisibility: (visible: boolean): void =>
    ipcRenderer.send('app/setWindowButtonVisibility', visible),
  onWindowFocus: (callback: (e: unknown) => void) => {
    ipcRenderer.on('app/focused', callback);
    return () => {
      ipcRenderer.removeListener('app/focused', callback);
    };
  },
  onWindowBlur: (callback: (e: unknown) => void) => {
    ipcRenderer.on('app/blurred', callback);
    return () => {
      ipcRenderer.removeListener('app/blurred', callback);
    };
  }
};

const theme = {
  listenForSystemThemeChanges: (
    callback: (e: unknown, isDarkMode: boolean, usingSystemTheme: boolean) => void
  ) => ipcRenderer.on('app/systemThemeChange', callback),
  changeAppTheme: (appTheme?: AppTheme): void => ipcRenderer.send('app/changeAppTheme', appTheme),
  stoplisteningForSystemThemeChanges: (
    callback: (e: unknown, isDarkMode: boolean, usingSystemTheme: boolean) => void
  ) => ipcRenderer.removeListener('app/systemThemeChange', callback)
};

const playerControls = {
  setSongReaction: (
    songIds: number[],
    reaction?: SongReaction
  ): Promise<SetSongReactionReturnValue | undefined> =>
    ipcRenderer.invoke('app/setSongReaction', songIds, reaction)
};

const audioLibraryControls = {
  checkForStartUpSongs: (): Promise<AudioPlayerData | undefined> =>
    ipcRenderer.invoke('app/checkForStartUpSongs'),
  addSongsFromFolderStructures: (
    structures: FolderStructure[],
    sortType?: SongSortTypes
  ): Promise<SongData[]> =>
    ipcRenderer.invoke('app/addSongsFromFolderStructures', structures, sortType),

  getSong: (songId: number, updateListeningRate = true): Promise<AudioPlayerData> =>
    ipcRenderer.invoke('app/getSong', songId, updateListeningRate),
  getAllSongs: (
    sortType?: SongSortTypes,
    filterType?: SongFilterTypes,
    paginatingData?: PaginatingData
  ): Promise<PaginatedResult<AudioInfo, SongSortTypes>> =>
    ipcRenderer.invoke('app/getAllSongs', sortType, filterType, paginatingData),
  getSongInfo: (
    songIds: number[],
    sortType?: SongSortTypes,
    filterType?: SongFilterTypes,
    limit?: number,
    preserveIdOrder = false
  ): Promise<SongData[] | undefined> =>
    ipcRenderer.invoke('app/getSongInfo', songIds, sortType, filterType, limit, preserveIdOrder),
  getAllHistorySongs: (
    sortType?: SongSortTypes,
    paginatingData?: PaginatingData
  ): Promise<PaginatedResult<SongData, SongSortTypes>> =>
    ipcRenderer.invoke('app/getAllHistorySongs', sortType, paginatingData),
  getAllFavoriteSongs: (
    sortType?: SongSortTypes,
    paginatingData?: PaginatingData
  ): Promise<PaginatedResult<SongData, SongSortTypes>> =>
    ipcRenderer.invoke('app/getAllFavoriteSongs', sortType, paginatingData),
  getSongListeningData: (songIds: number[]): Promise<SongListeningData[]> =>
    ipcRenderer.invoke('app/getSongListeningData', songIds),
  updateSongListeningData: (
    songId: number,
    dataType: ListeningDataEvents,
    dataUpdateType: number,
    chosenByUser?: boolean
  ): Promise<void> =>
    ipcRenderer.invoke(
      'app/updateSongListeningData',
      songId,
      dataType,
      dataUpdateType,
      chosenByUser
    ),
  resyncSongsLibrary: (): Promise<true> => ipcRenderer.invoke('app/resyncSongsLibrary'),
  getUnparsableSongs: (): Promise<UnparsableSong[]> => ipcRenderer.invoke('app/getUnparsableSongs'),
  retryUnparsableSong: (songPath: string): Promise<boolean> =>
    ipcRenderer.invoke('app/retryUnparsableSong', songPath),
  retryAllUnparsableSongs: (): Promise<{ succeeded: number; failed: number }> =>
    ipcRenderer.invoke('app/retryAllUnparsableSongs'),
  dismissUnparsableSong: (id: number): Promise<boolean> =>
    ipcRenderer.invoke('app/dismissUnparsableSong', id),
  revealUnparsableSongInFileExplorer: (songPath: string): void =>
    ipcRenderer.send('app/revealUnparsableSongInFileExplorer', songPath),
  deleteUnparsableSongFromSystem: (songPath: string): PromiseFunctionReturn =>
    ipcRenderer.invoke('app/deleteUnparsableSongFromSystem', songPath),

  getBlacklistData: (): Promise<Blacklist> => ipcRenderer.invoke('app/getBlacklistData'),
  blacklistSongs: (songIds: number[]): Promise<void> =>
    ipcRenderer.invoke('app/blacklistSongs', songIds),
  restoreBlacklistedSongs: (songIds: number[]): Promise<void> =>
    ipcRenderer.invoke('app/restoreBlacklistedSongs', songIds),
  deleteSongsFromSystem: (
    absoluteFilePaths: string[],
    isPermanentDelete: boolean
  ): PromiseFunctionReturn =>
    ipcRenderer.invoke('app/deleteSongsFromSystem', absoluteFilePaths, isPermanentDelete),
  generatePalettes: (): Promise<void> => ipcRenderer.invoke('app/generatePalettes'),
  clearSongHistory: (): PromiseFunctionReturn => ipcRenderer.invoke('app/clearSongHistory')
};

const suggestions = {
  getArtistDuplicates: (artistName: string): Promise<Artist[]> =>
    ipcRenderer.invoke('app/getArtistDuplicates', artistName),

  resolveArtistDuplicates: (
    selectedArtistId: number,
    duplicateIds: number[]
  ): Promise<UpdateSongDataResult | undefined> =>
    ipcRenderer.invoke('app/resolveArtistDuplicates', selectedArtistId, duplicateIds),

  resolveSeparateArtists: (
    separateArtistId: number,
    separateArtistNames: string[]
  ): Promise<UpdateSongDataResult | undefined> =>
    ipcRenderer.invoke('app/resolveSeparateArtists', separateArtistId, separateArtistNames),

  resolveFeaturingArtists: (
    songId: number,
    featArtistNames: string[],
    removeFeatInfoInTitle?: boolean
  ): Promise<UpdateSongDataResult | undefined> =>
    ipcRenderer.invoke(
      'app/resolveFeaturingArtists',
      songId,
      featArtistNames,
      removeFeatInfoInTitle
    )
};

// $ APP PLAYER UNKNOWN SONGS FETCHING APIS
const unknownSource = {
  playSongFromUnknownSource: (callback: (_: unknown, audioPlayerData: AudioPlayerData) => void) =>
    ipcRenderer.on('app/playSongFromUnknownSource', callback),
  getSongFromUnknownSource: (songPath: string): Promise<AudioPlayerData> =>
    ipcRenderer.invoke('app/getSongFromUnknownSource', songPath),
  removePlaySongFromUnknownSourceEvent: (
    callback: (_: unknown, audioPlayerData: AudioPlayerData) => void
  ) => ipcRenderer.removeListener('app/playSongFromUnknownSource', callback)
};

// $ QUIT EVENT HANDLING
const quitEvent = {
  beforeQuitEvent: (callback: (e: unknown) => void) =>
    ipcRenderer.on('app/beforeQuitEvent', callback),
  removeBeforeQuitEventListener: (callback: (...args: unknown[]) => void) =>
    ipcRenderer.removeListener('app/beforeQuitEvent', callback)
};

// $ SYSTEM BATTERY RELATED EVENTS
const battery = {
  listenForBatteryPowerStateChanges: (callback: (_: unknown, isOnBatteryPower: boolean) => void) =>
    ipcRenderer.on('app/isOnBatteryPower', callback),
  stopListeningForBatteryPowerStateChanges: (
    callback: (_: unknown, isOnBatteryPower: boolean) => void
  ) => ipcRenderer.removeListener('app/isOnBatteryPower', callback)
};

// $ APP FULL-SCREEN EVENTS
const fullscreen = {
  onEnterFullscreen: (callback: (e: unknown) => void) => {
    ipcRenderer.on('app/enteredFullscreen', callback);
    return () => {
      ipcRenderer.removeListener('app/enteredFullscreen', callback);
    };
  },
  onLeaveFullscreen: (callback: (e: unknown) => void) => {
    ipcRenderer.on('app/leftFullscreen', callback);
    return () => {
      ipcRenderer.removeListener('app/leftFullscreen', callback);
    };
  }
};

// $ APP SEARCH
const search = {
  search: (
    filter: SearchFilters,
    value: string,
    updateSearchHistory?: boolean,
    isSimilaritySearchEnabled?: boolean
  ): Promise<SearchResult> =>
    ipcRenderer.invoke('app/search', filter, value, updateSearchHistory, isSimilaritySearchEnabled),
  clearSearchHistory: (searchText?: string[]): Promise<boolean> =>
    ipcRenderer.invoke('app/clearSearchHistory', searchText)
};

// $ SONG LYRICS
const lyrics = {
  getSongLyrics: (
    songInfo: LyricsRequestTrackInfo,
    lyricsType?: LyricsTypes,
    lyricsRequestType?: LyricsRequestTypes,
    saveLyricsAutomatically?: AutomaticallySaveLyricsTypes
  ): Promise<SongLyrics | undefined> =>
    ipcRenderer.invoke(
      'app/getSongLyrics',
      songInfo,
      lyricsType,
      lyricsRequestType,
      saveLyricsAutomatically
    ),

  getTranslatedLyrics: (languageCode: LanguageCodes): Promise<SongLyrics | undefined> =>
    ipcRenderer.invoke('app/getTranslatedLyrics', languageCode),

  romanizeLyrics: (): Promise<SongLyrics | undefined> => ipcRenderer.invoke('app/romanizeLyrics'),

  convertLyricsToPinyin: (): Promise<SongLyrics | undefined> =>
    ipcRenderer.invoke('app/convertLyricsToPinyin'),

  convertLyricsToRomaja: (): Promise<SongLyrics | undefined> =>
    ipcRenderer.invoke('app/convertLyricsToRomaja'),

  resetLyrics: (): Promise<SongLyrics> => ipcRenderer.invoke('app/resetLyrics'),

  saveLyricsToSong: (songPath: string, text: SongLyrics): Promise<void> =>
    ipcRenderer.invoke('app/saveLyricsToSong', songPath, text),

  saveLyricsToLrcFile: (
    songPath: string,
    text: SongLyrics
  ): Promise<{ saved: boolean; filePath?: string }> =>
    ipcRenderer.invoke('app/saveLyricsToLrcFile', songPath, text)
};

// $ APP MESSAGES
const messages = {
  getMessageFromMain: (
    callback: (event: unknown, messageCode: MessageCodes, data: Record<string, unknown>) => void
  ) => ipcRenderer.on('app/sendMessageToRendererEvent', callback),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  removeMessageToRendererEventListener: (callback: (...args: any[]) => void) =>
    ipcRenderer.removeListener('app/sendMessageToRendererEvent', callback)
};

// $ APP DATA UPDATE EVENTS
const dataUpdates = {
  dataUpdateEvent: (callback: (e: unknown, dataEvents: DataUpdateEvent[]) => void) =>
    ipcRenderer.on('app/dataUpdateEvent', callback),
  removeDataUpdateEventListeners: () => ipcRenderer.removeAllListeners('app/dataUpdateEvent')
};

// $  UPDATE SONG DATA
const songUpdates = {
  updateSongId3Tags: (
    songIdOrPath: string,
    tags: SongTags,
    sendUpdatedData: boolean,
    isKnownSource: boolean
  ): Promise<UpdateSongDataResult> =>
    ipcRenderer.invoke('app/updateSongId3Tags', songIdOrPath, tags, sendUpdatedData, isKnownSource),
  reParseSong: (songPath: string): Promise<SavableSongData | undefined> =>
    ipcRenderer.invoke('app/reParseSong', songPath),
  getSongId3Tags: (songIdOrPath: string, isKnownSource: boolean): Promise<SongTags> =>
    ipcRenderer.invoke('app/getSongId3Tags', songIdOrPath, isKnownSource),
  getImgFileLocation: (): Promise<string> => ipcRenderer.invoke('app/getImgFileLocation'),

  revealSongInFileExplorer: (songId: number): void =>
    ipcRenderer.send('app/revealSongInFileExplorer', songId),
  saveArtworkToSystem: (artworkPath: string, saveName?: string): void =>
    ipcRenderer.send('app/saveArtworkToSystem', artworkPath, saveName),
  isMetadataUpdatesPending: (songPath: string): Promise<boolean> =>
    ipcRenderer.invoke('app/isMetadataUpdatesPending', songPath)
};

// $ FETCH SONG DATA FROM INTERNET
const songDataFromInternet = {
  searchSongMetadataResultsInInternet: (
    songTitle: string,
    songArtists: string[]
  ): Promise<SongMetadataResultFromInternet[]> =>
    ipcRenderer.invoke('app/searchSongMetadataResultsInInternet', songTitle, songArtists),
  fetchSongMetadataFromInternet: (
    songTitle: string,
    songArtists: string[]
  ): Promise<SongMetadataResultFromInternet[]> =>
    ipcRenderer.invoke('app/fetchSongMetadataFromInternet', songTitle, songArtists)
};

// $ APP USER DATA
const userData = {
  getUserData: (): Promise<UserData> => ipcRenderer.invoke('app/getUserData'),
  saveUserData: (dataType: UserDataTypes, data: unknown) =>
    ipcRenderer.invoke('app/saveUserData', dataType, data)
};

// $ STORAGE DATA
const storageData = {
  getStorageUsage: (forceRefresh?: boolean): Promise<StorageMetrics> =>
    ipcRenderer.invoke('app/getStorageUsage', forceRefresh),
  getDatabaseMetrics: (): Promise<DatabaseMetrics> => ipcRenderer.invoke('app/getDatabaseMetrics')
};

//  $ USER SETTINGS
const settings = {
  getUserSettings: (): Promise<UserSettings> => ipcRenderer.invoke('app/getUserSettings'),
  saveUserSettings: (settings: UserSettingsUpdate): Promise<void> =>
    ipcRenderer.invoke('app/saveUserSettings', settings),

  updateDiscordRpcState: (enableDiscordRpc: boolean): Promise<void> =>
    ipcRenderer.invoke('app/saveUserSettings', {
      enableDiscordRPC: enableDiscordRpc
    }),
  updateSaveLyricsInLrcFilesForSupportedSongs: (enableSave: boolean): Promise<void> =>
    ipcRenderer.invoke('app/saveUserSettings', {
      saveLyricsInLrcFilesForSupportedSongs: enableSave
    }),
  updateCustomLrcFilesSaveLocation: (location: string): Promise<void> =>
    ipcRenderer.invoke('app/saveUserSettings', {
      customLrcFilesSaveLocation: location
    }),
  updateOpenWindowAsHiddenOnSystemStart: (enable: boolean): Promise<void> =>
    ipcRenderer.invoke('app/saveUserSettings', {
      openWindowAsHiddenOnSystemStart: enable
    }),
  updateHideWindowOnCloseState: (enable: boolean): Promise<void> =>
    ipcRenderer.invoke('app/saveUserSettings', { hideWindowOnClose: enable }),
  updateTraySingleClickBehavior: (enable: boolean): Promise<void> =>
    ipcRenderer.invoke('app/updateTraySingleClickBehavior', enable),
  updateSaveVerboseLogs: (enable: boolean): Promise<void> =>
    ipcRenderer.invoke('app/saveUserSettings', { saveVerboseLogs: enable })
};

// $ FOLDER DATA
const folderData = {
  getFolderData: (folderPaths: string[], sortType?: FolderSortTypes): Promise<MusicFolder[]> =>
    ipcRenderer.invoke('app/getFolderData', folderPaths, sortType),
  blacklistFolders: (folderPaths: string[]): Promise<void> =>
    ipcRenderer.invoke('app/blacklistFolders', folderPaths),
  restoreBlacklistedFolders: (folderPaths: string[]): Promise<void> =>
    ipcRenderer.invoke('app/restoreBlacklistedFolders', folderPaths),
  toggleBlacklistedFolders: (folderPaths: string[], isBlacklistFolder?: boolean): Promise<void> =>
    ipcRenderer.invoke('app/toggleBlacklistedFolders', folderPaths, isBlacklistFolder),
  revealFolderInFileExplorer: (folderPath: string): void =>
    ipcRenderer.send('app/revealFolderInFileExplorer', folderPath),
  getFolderStructures: (): Promise<FolderStructure[]> =>
    ipcRenderer.invoke('app/getFolderStructures'),
  removeAMusicFolder: (absolutePath: string): Promise<void> =>
    ipcRenderer.invoke('app/removeAMusicFolder', absolutePath)
};

// $ ARTISTS DATA
const artistsData = {
  getArtistData: (
    artistIdsOrNames?: (string | number)[],
    sortType?: ArtistSortTypes,
    filterType?: ArtistFilterTypes,
    start?: number,
    end?: number,
    limit?: number
  ): Promise<PaginatedResult<Artist, ArtistSortTypes>> => {
    const stringIds = artistIdsOrNames?.map(String);
    return ipcRenderer.invoke(
      'app/getArtistData',
      stringIds,
      sortType,
      filterType,
      start,
      end,
      limit
    );
  },
  toggleLikeArtists: (
    artistIds: number[],
    likeArtist?: boolean
  ): Promise<ToggleLikeSongReturnValue | undefined> =>
    ipcRenderer.invoke('app/toggleLikeArtists', artistIds, likeArtist),
  getArtistArtworks: (artistId: number): Promise<ArtistInfoFromNet | undefined> =>
    ipcRenderer.invoke('app/getArtistArtworks', artistId)
};

// $ GENRES DATA
const genresData = {
  getGenresData: (
    genreNamesOrIds?: (string | number)[],
    sortType?: GenreSortTypes,
    start?: number,
    end?: number
  ): Promise<PaginatedResult<Genre, GenreSortTypes>> => {
    const stringIds = genreNamesOrIds?.map(String);
    return ipcRenderer.invoke('app/getGenresData', stringIds, sortType, start, end);
  }
};

// $ ALBUMS DATA
const albumsData = {
  getAlbumData: (
    albumTitlesOrIds?: (string | number)[],
    sortType?: AlbumSortTypes,
    start?: number,
    end?: number
  ): Promise<PaginatedResult<Album, AlbumSortTypes>> => {
    const stringIds = albumTitlesOrIds?.map(String);
    return ipcRenderer.invoke('app/getAlbumData', stringIds, sortType, start, end);
  }
};

// $ PLAYLIST DATA AND CONTROLS
const playlistsData = {
  getPlaylistData: (
    playlistIds?: number[],
    sortType?: PlaylistSortTypes,
    start?: number,
    end?: number,
    onlyMutablePlaylists?: boolean
  ): Promise<PaginatedResult<Playlist, PlaylistSortTypes>> =>
    ipcRenderer.invoke(
      'app/getPlaylistData',
      playlistIds,
      sortType,
      start,
      end,
      onlyMutablePlaylists
    ),
  addNewPlaylist: (
    playlistName: string,
    songIds?: number[],
    artworkPath?: string
  ): Promise<{ success: boolean; message?: string; playlist?: Playlist }> =>
    ipcRenderer.invoke('app/addNewPlaylist', playlistName, songIds, artworkPath),
  addSongsToPlaylist: (playlistId: number, songIds: number[]): PromiseFunctionReturn =>
    ipcRenderer.invoke('app/addSongsToPlaylist', playlistId, songIds),
  addArtworkToAPlaylist: (
    playlistId: number,
    artworkPath: string
  ): Promise<ArtworkPaths | undefined> =>
    ipcRenderer.invoke('app/addArtworkToAPlaylist', playlistId, artworkPath),
  renameAPlaylist: (playlistId: number, newName: string): Promise<void> =>
    ipcRenderer.invoke('app/renameAPlaylist', playlistId, newName),
  removeSongFromPlaylist: (playlistId: number, songId: number): PromiseFunctionReturn =>
    ipcRenderer.invoke('app/removeSongFromPlaylist', playlistId, songId),
  reorderPlaylistSongs: (playlistId: number, orderedSongIds: number[]): Promise<void> =>
    ipcRenderer.invoke('app/reorderPlaylistSongs', playlistId, orderedSongIds),
  removePlaylists: (playlistIds: number[]) =>
    ipcRenderer.invoke('app/removePlaylists', playlistIds),
  getArtworksForMultipleArtworksCover: (
    songIds: number[]
  ): Promise<{ songId: number; artworkPaths: ArtworkPaths }[]> =>
    ipcRenderer.invoke('app/getArtworksForMultipleArtworksCover', songIds),
  exportPlaylist: (playlistId: number): Promise<void> =>
    ipcRenderer.invoke('app/exportPlaylist', playlistId),
  importPlaylist: (targetPlaylistId?: number): Promise<void> =>
    ipcRenderer.invoke('app/importPlaylist', targetPlaylistId),
  importPlaylistFromPath: (
    filePath: string,
    targetPlaylistId?: number
  ): Promise<PlaylistImportFromPathResult> =>
    ipcRenderer.invoke('app/importPlaylistFromPath', filePath, targetPlaylistId)
};

type PlaylistImportFromPathResult =
  | { success: true }
  | { success: false; code: 'INVALID_PATH' | 'INVALID_TARGET_PLAYLIST' };

const queue = {
  getQueueInfo: (queueType: QueueTypes, id: string): Promise<QueueInfo | undefined> =>
    ipcRenderer.invoke('app/getQueueInfo', queueType, id)
};

// $ APP LOGS
const log = {
  sendLogs: (
    mes: string | Error,
    data?: Record<string, unknown>,
    logToConsoleType: LogMessageTypes = 'INFO',
    forceWindowRestart = false,
    forceMainRestart = false
  ): Promise<unknown> => {
    return ipcRenderer.invoke(
      'app/getRendererLogs',
      mes,
      data,
      logToConsoleType,
      forceWindowRestart,
      forceMainRestart
    );
  },
  openLogFile: (): void => ipcRenderer.send('app/openLogFile')
};

// $ APP MINI PLAYER CONTROLS
const miniPlayer = {
  toggleMiniPlayerAlwaysOnTop: (isMiniPlayerAlwaysOnTop: boolean): Promise<void> =>
    ipcRenderer.invoke('app/toggleMiniPlayerAlwaysOnTop', isMiniPlayerAlwaysOnTop)
};

// $ APP SETTINGS HELPER FUNCTIONS
const settingsHelpers = {
  getAppLanguage: (lang: LanguageCodes): void => ipcRenderer.send('app/getAppLanguage', lang),
  openInBrowser: (url: string): void => ipcRenderer.send('app/openInBrowser', url),
  toggleAutoLaunch: (autoLaunchState: boolean): Promise<void> =>
    ipcRenderer.invoke('app/toggleAutoLaunch', autoLaunchState),
  openDevtools: () => ipcRenderer.send('app/openDevTools'),
  networkStatusChange: (isConnected: boolean): void =>
    ipcRenderer.send('app/networkStatusChange', isConnected),
  exportAppData: (): Promise<void> => ipcRenderer.invoke('app/exportAppData'),
  importAppData: (): Promise<void> => ipcRenderer.invoke('app/importAppData'),
  getFolderLocation: (): Promise<string> => ipcRenderer.invoke('app/getFolderLocation'),

  // User Keyboard Shortcuts
  getUserKeyboardShortcuts: (): Promise<ShortcutOverrides> =>
    ipcRenderer.invoke('app/getUserKeyboardShortcuts'),
  saveUserKeyboardShortcuts: (shortcuts: ShortcutOverrides): Promise<void> =>
    ipcRenderer.invoke('app/saveUserKeyboardShortcuts', shortcuts),

  // User Equalizer Preset
  getUserEqualizerPreset: (): Promise<{
    frequencyBands: number[];
    preAmpValue: number;
    presetName?: string;
    isEnabled?: boolean;
  }> => ipcRenderer.invoke('app/getUserEqualizerPreset'),
  saveUserEqualizerPreset: (presetData: {
    presetName?: string;
    frequencyBands?: number[];
    preAmpValue?: number;
    isEnabled?: boolean;
  }): Promise<void> => ipcRenderer.invoke('app/saveUserEqualizerPreset', presetData),

  // Ignored Items
  getIgnoredArtists: (): Promise<number[]> => ipcRenderer.invoke('app/getIgnoredArtists'),
  addIgnoredArtist: (artistId: number): Promise<void> =>
    ipcRenderer.invoke('app/addIgnoredArtist', artistId),
  removeIgnoredArtist: (artistId: number): Promise<void> =>
    ipcRenderer.invoke('app/removeIgnoredArtist', artistId),

  getIgnoredFeaturingArtists: (): Promise<number[]> =>
    ipcRenderer.invoke('app/getIgnoredFeaturingArtists'),
  addIgnoredFeaturingArtist: (artistId: number): Promise<void> =>
    ipcRenderer.invoke('app/addIgnoredFeaturingArtist', artistId),
  removeIgnoredFeaturingArtist: (artistId: number): Promise<void> =>
    ipcRenderer.invoke('app/removeIgnoredFeaturingArtist', artistId),

  getIgnoredDuplicateMetadata: (): Promise<Array<{ duplicateGroupId: string; songId: number }>> =>
    ipcRenderer.invoke('app/getIgnoredDuplicateMetadata'),
  addIgnoredDuplicate: (duplicateGroupId: string, songId: number): Promise<void> =>
    ipcRenderer.invoke('app/addIgnoredDuplicate', duplicateGroupId, songId),

  toggleSmartAutoPlay: (enable?: boolean): Promise<boolean> =>
    ipcRenderer.invoke('app/toggleSmartAutoPlay', enable)
};

// $ APP RESTART OR RESET
const appControls = {
  restartRenderer: (reason: string): void => ipcRenderer.send('app/restartRenderer', reason),
  restartApp: (reason: string): void => ipcRenderer.send('app/restartApp', reason),
  resetApp: (): void => {
    ipcRenderer.removeAllListeners('app/beforeQuitEvent');
    ipcRenderer.send('app/resetApp');
  },
  stopScreenSleeping: () => ipcRenderer.send('app/stopScreenSleeping'),

  allowScreenSleeping: () => ipcRenderer.send('app/allowScreenSleeping')
};

// $ OTHER
const utils = {
  showFilePath: (file: File) => {
    const path = webUtils.getPathForFile(file);
    return path;
  },
  path: {
    join: (...args: string[]) => args.join('/')
  },
  getExtension: (dir: string) => {
    const regex = /(?<name>.+)\.(?<ext>[\w\d]+)(?<search>\?.+)?$/;
    const match = dir.match(regex);
    const ext = match?.groups?.ext || '';
    return ext;
  },
  getBaseName: (dir: string) => {
    const base =
      dir
        .split(/[/\\]/)
        .filter((x) => x)
        .at(-1) || '';
    return base;
  },
  removeDefaultAppProtocolFromFilePath: (filePath: string) => {
    const protocolPrefixRegex = /^nora:[/\\]{1,2}localfiles[/\\]{1,2}/i;
    if (protocolPrefixRegex.test(filePath)) {
      const queryIndex = filePath.indexOf('?');
      const pathWithoutQuery = queryIndex === -1 ? filePath : filePath.slice(0, queryIndex);
      const strippedPath = pathWithoutQuery.replace(protocolPrefixRegex, '');
      try {
        return decodeURIComponent(strippedPath);
      } catch {
        return strippedPath;
      }
    }
    if (filePath.startsWith('?')) return '';
    return filePath;
  },
  pathToFileURL: (filePath: string) => {
    if (!filePath) return '';
    let pathName = filePath.replace(/\\/g, '/');
    if (!pathName.startsWith('/')) {
      pathName = `/${pathName}`;
    }
    return encodeURI(`file://${pathName}`);
  }
};

const recommendations = {
  getPersonalizedRecommendations: (options?: {
    limit?: number;
    sessionSeedSongIds?: number[];
  }): Promise<RecommendedSongResult[]> =>
    ipcRenderer.invoke('app/recommendations/getPersonalized', options),

  getSimilarSongsForTrack: (songId: number, limit?: number): Promise<RecommendedSongResult[]> =>
    ipcRenderer.invoke('app/recommendations/getSimilarSongsForTrack', songId, limit),

  getSongRadioQueue: (seedSongId: number, queueLength?: number): Promise<number[]> =>
    ipcRenderer.invoke('app/recommendations/getSongRadioQueue', seedSongId, queueLength),
  getIndexingStatus: (): Promise<FeatureIndexingStatus> =>
    ipcRenderer.invoke('app/recommendations/getIndexingStatus'),

  pauseIndexing: (): Promise<void> => ipcRenderer.invoke('app/recommendations/pauseIndexing'),

  resumeIndexing: (): Promise<void> => ipcRenderer.invoke('app/recommendations/resumeIndexing'),

  setFastIndexing: (enabled: boolean): Promise<void> =>
    ipcRenderer.invoke('app/recommendations/setFastIndexing', enabled),

  reindex: (mode: 'missing' | 'all'): Promise<void> =>
    ipcRenderer.invoke('app/recommendations/reindex', mode),

  getSongFeatures: (songId: number): Promise<SongAudioFeaturesData | null> =>
    ipcRenderer.invoke('app/recommendations/getSongFeatures', songId),

  analyzeSong: (songId: number): Promise<SongAudioFeaturesData | null> =>
    ipcRenderer.invoke('app/recommendations/analyzeSong', songId),

  onIndexingProgress: (callback: (status: FeatureIndexingStatus) => void): (() => void) => {
    const handler = (_event: unknown, status: FeatureIndexingStatus) => callback(status);
    ipcRenderer.on('app/recommendations/indexingProgress', handler);
    return () => {
      ipcRenderer.removeListener('app/recommendations/indexingProgress', handler);
    };
  }
};

const appUpdates = {
  getStatus: (): Promise<AppUpdateStatus> => ipcRenderer.invoke('app/getAppUpdateStatus'),
  checkForUpdates: (options?: { isManual?: boolean }): Promise<AppUpdateStatus> =>
    ipcRenderer.invoke('app/checkForUpdates', options),
  downloadUpdate: (): Promise<unknown> => ipcRenderer.invoke('app/downloadUpdate'),
  quitAndInstallUpdate: (): Promise<void> => ipcRenderer.invoke('app/quitAndInstallUpdate'),
  onStatusChange: (callback: (status: AppUpdateStatus) => void) => {
    const handler = (_event: unknown, status: AppUpdateStatus) => callback(status);
    ipcRenderer.on('app/updateStateChange', handler);
    return () => {
      ipcRenderer.removeListener('app/updateStateChange', handler);
    };
  }
};

const playback = {
  getState: (): Promise<PlaybackStateSnapshot> => ipcRenderer.invoke('app/playback/getState'),
  getQueue: (): Promise<QueueStateSnapshot> => ipcRenderer.invoke('app/playback/getQueue'),
  playSong: (songId: number, autoPlay = true, chosenByUser = true): Promise<AudioPlayerData> =>
    ipcRenderer.invoke('app/playback/playSong', songId, autoPlay, chosenByUser),
  playUnknownSource: (filePath: string, autoPlay = true): Promise<AudioPlayerData> =>
    ipcRenderer.invoke('app/playback/playUnknownSource', filePath, autoPlay),
  togglePlayPause: (forcePlay?: boolean): Promise<void> =>
    ipcRenderer.invoke('app/playback/togglePlayPause', forcePlay),
  play: (): Promise<void> => ipcRenderer.invoke('app/playback/play'),
  pause: (): Promise<void> => ipcRenderer.invoke('app/playback/pause'),
  stop: (): Promise<void> => ipcRenderer.invoke('app/playback/stop'),
  seek: (positionSecs: number): Promise<void> =>
    ipcRenderer.invoke('app/playback/seek', positionSecs),
  skipNext: (reason?: SongSkipReason): Promise<void> =>
    ipcRenderer.invoke('app/playback/skipNext', reason),
  skipPrevious: (): Promise<void> => ipcRenderer.invoke('app/playback/skipPrevious'),
  setVolume: (volume: number): Promise<void> =>
    ipcRenderer.invoke('app/playback/setVolume', volume),
  toggleMute: (forceMuted?: boolean): Promise<void> =>
    ipcRenderer.invoke('app/playback/toggleMute', forceMuted),
  setRepeatMode: (mode?: RepeatTypes): Promise<void> =>
    ipcRenderer.invoke('app/playback/setRepeatMode', mode),
  toggleShuffle: (forceShuffling?: boolean): Promise<void> =>
    ipcRenderer.invoke('app/playback/toggleShuffle', forceShuffling),
  setPlaybackRate: (rate: number): Promise<void> =>
    ipcRenderer.invoke('app/playback/setPlaybackRate', rate),
  setAudioDevice: (deviceName: string): Promise<void> =>
    ipcRenderer.invoke('app/playback/setAudioDevice', deviceName),
  listDevices: (): Promise<string[]> => ipcRenderer.invoke('app/playback/listDevices'),
  getDefaultDevice: (): Promise<string> => ipcRenderer.invoke('app/playback/getDefaultDevice'),
  setEqualizer: (gains: number[], presetName?: string, preAmpValue?: number): Promise<void> =>
    ipcRenderer.invoke('app/playback/setEqualizer', gains, presetName, preAmpValue),
  createQueue: (
    songIds: number[],
    queueType: QueueTypes,
    isShuffle?: boolean,
    queueId?: string | number,
    startPlaying?: boolean
  ): Promise<void> =>
    ipcRenderer.invoke(
      'app/playback/createQueue',
      songIds,
      queueType,
      isShuffle,
      queueId,
      startPlaying
    ),
  addToQueue: (songIds: number[]): Promise<void> =>
    ipcRenderer.invoke('app/playback/addToQueue', songIds),
  insertNext: (songIds: number[]): Promise<void> =>
    ipcRenderer.invoke('app/playback/insertNext', songIds),
  removeFromQueue: (position: number): Promise<void> =>
    ipcRenderer.invoke('app/playback/removeFromQueue', position),
  reorderQueue: (fromIndex: number, toIndex: number): Promise<void> =>
    ipcRenderer.invoke('app/playback/reorderQueue', fromIndex, toIndex),
  clearQueue: (): Promise<void> => ipcRenderer.invoke('app/playback/clearQueue'),
  jumpToQueueIndex: (position: number, autoPlay = true): Promise<void> =>
    ipcRenderer.invoke('app/playback/jumpToQueueIndex', position, autoPlay),
  updateCurrentSongReaction: (reaction: SongReaction): Promise<void> =>
    ipcRenderer.invoke('app/playback/updateCurrentSongReaction', reaction),
  skipNextIfAvailable: (): Promise<boolean> =>
    ipcRenderer.invoke('app/playback/skipNextIfAvailable'),

  onStateChanged: (callback: (state: PlaybackStateSnapshot) => void): (() => void) => {
    const handler = (_: unknown, state: PlaybackStateSnapshot) => callback(state);
    ipcRenderer.on('playback/stateChanged', handler);
    return () => ipcRenderer.removeListener('playback/stateChanged', handler);
  },
  onQueueChanged: (callback: (queue: QueueStateSnapshot) => void): (() => void) => {
    const handler = (_: unknown, queue: QueueStateSnapshot) => callback(queue);
    ipcRenderer.on('playback/queueChanged', handler);
    return () => ipcRenderer.removeListener('playback/queueChanged', handler);
  },
  onPositionTick: (callback: (tick: PlaybackPositionTick) => void): (() => void) => {
    const handler = (_: unknown, tick: PlaybackPositionTick) => callback(tick);
    ipcRenderer.on('playback/positionTick', handler);
    return () => ipcRenderer.removeListener('playback/positionTick', handler);
  },
  onError: (callback: (err: PlaybackErrorEvent) => void): (() => void) => {
    const handler = (_: unknown, err: PlaybackErrorEvent) => callback(err);
    ipcRenderer.on('playback/error', handler);
    return () => ipcRenderer.removeListener('playback/error', handler);
  },
  onDevicesChanged: (
    callback: (payload: { defaultDevice: string; devices: string[] }) => void
  ): (() => void) => {
    const handler = (_: unknown, data: { defaultDevice: string; devices: string[] }) =>
      callback(data);
    ipcRenderer.on('playback/devicesChanged', handler);
    return () => ipcRenderer.removeListener('playback/devicesChanged', handler);
  }
};

// $ LISTENBRAINZ
const listenBrainz = {
  connect: (
    token: string,
    serverUrl?: string | null
  ): Promise<{ success: boolean; username?: string; error?: string }> =>
    ipcRenderer.invoke('app/listenBrainz/connect', token, serverUrl),
  disconnect: (): Promise<void> => ipcRenderer.invoke('app/listenBrainz/disconnect'),
  getSessionStatus: (): Promise<ListenBrainzSessionStatus> =>
    ipcRenderer.invoke('app/listenBrainz/getSessionStatus'),
  flushQueue: (): Promise<void> => ipcRenderer.invoke('app/listenBrainz/flushQueue'),
  getOnlineAlbumInfo: (albumId: number): Promise<OnlineAlbumInfo | undefined> =>
    ipcRenderer.invoke('app/listenBrainz/getOnlineAlbumInfo', albumId),
  getSimilarTracks: (songId: number): Promise<SimilarTracksOutput | undefined> =>
    ipcRenderer.invoke('app/listenBrainz/getSimilarTracks', songId)
};

export const api = {
  appUpdates,
  playback,
  properties,
  windowControls,
  theme,
  playerControls,
  audioLibraryControls,
  recommendations,
  suggestions,
  unknownSource,
  quitEvent,
  battery,
  fullscreen,
  search,
  lyrics,
  messages,
  dataUpdates,
  songUpdates,
  songDataFromInternet,
  userData,
  storageData,
  folderData,
  artistsData,
  genresData,
  albumsData,
  playlistsData,
  log,
  miniPlayer,
  settings,
  settingsHelpers,
  appControls,
  utils,
  queue,
  listenBrainz
};

contextBridge.exposeInMainWorld('api', api);
