import type { db } from '@main/db/db';
import type { GetAllSongListeningDataReturnType } from '@main/db/queries/listens';
import { ReactElement, ReactNode } from 'react';
import type { SupportedLanguageCode } from 'src/renderer/src/i18n';

import { api } from '../preload';
import { ButtonProps } from '../renderer/src/components/Button';
import { DropdownOption } from '../renderer/src/components/Dropdown';
import { songSortTypes } from '../renderer/src/components/SongsPage/SongOptions';

declare global {
  interface Window {
    electron: ElectronAPI;
    api: typeof api;
  }

  type LogMessageTypes = 'INFO' | 'WARN' | 'ERROR';

  type IpcChannels =
    | 'app/checkForUpdates'
    | 'app/getAppUpdateStatus'
    | 'app/updateStateChange'
    | 'app/downloadUpdate'
    | 'app/quitAndInstallUpdate'
    | 'app/beforeQuitEvent'
    | 'app/Close'
    | 'app/minimize'
    | 'app/toggleMaximize'
    | 'app/focused'
    | 'app/blurred'
    | 'app/systemThemeChange'
    | 'app/getSongPosition'
    | 'app/incrementNoOfSongListens'
    | 'app/addMusicFolder'
    | 'app/getSong'
    | 'app/getAllSongs'
    | 'app/setSongReaction'
    | 'app/saveUserData'
    | 'app/getUserData'
    | 'app/search'
    | 'app/getSongLyrics'
    | 'app/getSongInfo'
    | 'app/openDevTools'
    | 'app/getArtistArtworks'
    | 'app/getArtistData'
    | 'app/getGenresData'
    | 'app/getAlbumData'
    | 'app/getPlaylistData'
    | 'app/addNewPlaylist'
    | 'app/removePlaylists'
    | 'app/addSongToPlaylist'
    | 'app/removeSongsFromLibrary'
    | 'app/deleteSongFromSystem'
    | 'app/resyncSongsLibrary'
    | 'app/restoreBlacklistedSong'
    | 'app/updateSongId3Tags'
    | 'app/getSongId3Tags'
    | 'app/openLogFile'
    | 'revealSongInFileExplorer'
    | 'app/openInBrowser'
    | 'app/removeAMusicFolder'
    | 'app/sendMessageToRendererEvent'
    | 'app/dataUpdateEvent'
    | 'app/toggleMiniPlayer'
    | 'app/toggleAutoLaunch'
    | 'app/updateTraySingleClickBehavior'
    | 'app/getFolderData'
    | 'app/restartRenderer'
    | 'app/restartApp'
    | 'app/resetApp'
    | 'app/player/songPlaybackStateChange'
    | 'app/player/toggleSongPlaybackState'
    | 'app/player/skipForward'
    | 'app/player/skipBackward'
    | 'app/player/toggleSongPlaybackState'
    | 'app/player/skipBackward'
    | 'app/audioEngine/ping'
    | 'app/audioEngine/play'
    | 'app/audioEngine/pause'
    | 'app/audioEngine/resume'
    | 'app/audioEngine/stop'
    | 'app/audioEngine/seek'
    | 'app/audioEngine/setVolume'
    | 'app/audioEngine/setVolumeWithRamp'
    | 'app/audioEngine/getPosition'
    | 'app/audioEngine/getDuration'
    | 'app/audioEngine/getDefaultDevice'
    | 'app/audioEngine/listDevices'
    | 'app/audioEngine/setDevice'
    | 'app/audioEngine/setPlaybackRate'
    | 'app/audioEngine/setEqBand'
    | 'app/audioEngine/resetEq'
    | 'app/recommendations/getPersonalized'
    | 'app/recommendations/getSimilarSongsForTrack'
    | 'app/recommendations/getSongRadioQueue'
    | 'app/recommendations/getIndexingStatus'
    | 'app/recommendations/pauseIndexing'
    | 'app/recommendations/resumeIndexing'
    | 'app/recommendations/setFastIndexing'
    | 'app/recommendations/reindex'
    | 'app/recommendations/indexingProgress'
    | 'app/listenBrainz/connect'
    | 'app/listenBrainz/disconnect'
    | 'app/listenBrainz/getSessionStatus'
    | 'app/listenBrainz/flushQueue'
    | 'app/listenBrainz/getOnlineAlbumInfo'
    | 'app/listenBrainz/getSimilarTracks';

  interface ImageCoverData {
    format: string;
    data: Buffer;
  }

  type SongReaction = 'neutral' | 'liked' | 'disliked';

  // ? Song data related types

  interface SavableSongData {
    songId: number;
    title: string;
    duration: number;
    artists?: { artistId: number; name: string }[];
    album?: { albumId: number; name: string };
    genres?: { genreId: number; name: string }[];
    albumArtists?: { artistId: number; name: string }[];
    bitrate?: number;
    trackNo?: number;
    discNo?: number;
    noOfChannels?: number;
    year?: number;
    sampleRate?: number;
    mbid?: string;
    bpm?: number;
    initialKey?: string;
    replayGainTrackGain?: number;
    replayGainTrackPeak?: number;
    grouping?: string;
    publisher?: string;
    isCompilation?: boolean;
    bitsPerSample?: number;
    isrc?: string;
    paletteId?: string;
    reaction: SongReaction;
    isArtworkAvailable: boolean;
    path: string;
    createdDate?: number;
    modifiedDate?: number;
    addedDate: number;
  }

  interface ArtworkPaths {
    isDefaultArtwork: boolean;
    artworkPath: string;
    optimizedArtworkPath: string;
  }

  interface SongData extends SavableSongData {
    artworkPaths: ArtworkPaths;
    isBlacklisted: boolean;
    paletteData?: PaletteData;
  }

  interface SongAudioFeaturesData {
    songId: number;
    rmsEnergy: number | null;
    crestFactor: number | null;
    zeroCrossingRate: number | null;
    spectralCentroid: number | null;
    lowEnergyRatio: number | null;
    midEnergyRatio: number | null;
    highEnergyRatio: number | null;
    estimatedBpm: number | null;
    pulseClarity: number | null;
    featureVersion: number;
    globalListeners?: number | null;
    globalPlaycount?: number | null;
    updatedAt: string | null;
  }

  interface FeatureIndexingStatus {
    status: 'idle' | 'indexing' | 'paused' | 'complete';
    totalSongs: number;
    indexedSongs: number;
    remainingSongs: number;
    percentage: number;
    isFastMode?: boolean;
    currentSong?: {
      songId: number;
      title: string;
      artists?: string;
    } | null;
  }

  interface RecommendedSongResult {
    song: SongData;
    score: number;
    reason: string;
    matchType: 'acoustic' | 'circadian' | 'rediscovery' | 'genre';
  }

  interface PaletteData extends NodeVibrantPalette {
    paletteId: string;
  }

  // Mirrors SetActivity from @xhayper/discord-rpc; timestamps are in milliseconds.
  interface DiscordActivity {
    details?: string;
    detailsUrl?: string;
    state?: string;
    stateUrl?: string;
    startTimestamp?: number;
    endTimestamp?: number;
    largeImageKey?: string;
    largeImageText?: string;
    largeImageUrl?: string;
    smallImageKey?: string;
    smallImageText?: string;
    smallImageUrl?: string;
    buttons?: Array<{
      label: string;
      url: string;
    }>;
    // 0 = app name, 1 = state (artist), 2 = details (title)
    statusDisplayType?: 0 | 1 | 2;
  }

  interface NodeVibrantPalette {
    DarkMuted?: NodeVibrantPaletteSwatch;
    DarkVibrant?: NodeVibrantPaletteSwatch;
    LightMuted?: NodeVibrantPaletteSwatch;
    LightVibrant?: NodeVibrantPaletteSwatch;
    Muted?: NodeVibrantPaletteSwatch;
    Vibrant?: NodeVibrantPaletteSwatch;
  }
  interface NodeVibrantPaletteSwatch {
    hsl: [number, number, number];
    hex: string;
    population: number;
    // rgb: [number, number, number];
    // bodyTextColor?: string;
    // titleTextColor?: string;
  }

  interface AudioPlayerData {
    songId: number;
    title: string;
    artists?: {
      artistId: number;
      name: string;
      artworkPath?: string;
      onlineArtworkPaths?: OnlineArtistArtworks;
    }[];
    duration: number;
    artwork?: string | Buffer | Uint8Array;
    artworkPath?: string;
    path: string;
    reaction: SongReaction;
    album?: { albumId: number; name: string };
    year?: number;
    paletteData?: PaletteData;
    isKnownSource: boolean;
    isBlacklisted: boolean;
  }

  interface AudioInfo {
    title: string;
    artists?: { artistId: number; name: string }[];
    album?: { albumId: number; name: string };
    duration: number;
    artworkPaths: ArtworkPaths;
    path: string;
    songId: number;
    addedDate: number;
    reaction: SongReaction;
    year?: number;
    paletteData?: PaletteData;
    isBlacklisted: boolean;
    trackNo?: number;
  }

  type PaginatingData = { start: number; end: number };

  interface PaginatedResult<DataType, SortType extends string> {
    data: DataType[];
    sortType?: SortType;
    start: number;
    end: number;
    total: number;
  }

  interface ToggleLikeSongReturnValue {
    likes: number[];
    dislikes: number[];
  }

  interface SetSongReactionReturnValue {
    liked: number[];
    disliked: number[];
    neutral: number[];
    clearedLikes: number[];
    clearedDislikes: number[];
  }

  // ? Song listening data related types

  interface SongListeningData {
    songId: number;
    playEvents: { playbackPercentage: string; createdAt: Date }[];
    skipEvents: { position: string; createdAt: Date }[];
    seekEvents: { position: string; createdAt: Date }[];
  }

  type ListeningDataEvents = 'SKIP' | 'SEEK' | 'LISTEN';
  // ? Audio player and lyrics related types

  type RepeatTypes = 'false' | 'repeat' | 'repeat-1';

  type PlayerTypes = 'normal' | 'mini' | 'full';

  type PlayerVolume = { isMuted: boolean; value: number };
  interface Player {
    isCurrentSongPlaying: boolean;
    volume: PlayerVolume;
    isRepeating: RepeatTypes;
    songPosition: number;
    isShuffling: boolean;
    isPlayerStalled: boolean;
    playbackRate: number;
  }

  type SongSkipReason = 'USER_SKIP' | 'PLAYER_SKIP';

  type AutomaticallySaveLyricsTypes = 'SYNCED' | 'SYNCED_OR_UN_SYNCED' | 'NONE';

  type LyricsTypes = 'ENHANCED_SYNCED' | 'SYNCED' | 'UN_SYNCED' | 'ANY';

  type LyricsRequestTypes = 'ONLINE_ONLY' | 'OFFLINE_ONLY' | 'ANY';

  type LyricsSource = 'IN_SONG_LYRICS' | string;

  export type SyncedLyricsLineWord = {
    text: string;
    start: number;
    end: number;
    unparsedText: string;
  };

  // Represents a single translation of a lyric line in a specific language
  interface TranslatedLyricLine {
    lang: string; // Language code of the translation
    text: string | SyncedLyricsLineWord[]; // Translated text or synced lyrics
  }

  // Represents a single line of lyrics, either synced or unsynced
  interface LyricLine {
    originalText: string | SyncedLyricsLineWord[]; // Original text of the lyric line
    romanizedText?: string | SyncedLyricsLineWord[]; // Romanized text of the lyric line (optional)
    translatedTexts: TranslatedLyricLine[]; // Array of translations in different languages
    //convertedLyrics: string | SyncedLyricsLineWord[]; // Converted lyrics
    start?: number; // Timing start (for synced lyrics only)
    end?: number; // Timing end (for synced lyrics only)
    isEnhancedSynced: boolean; // Indicates if the original text is enhanced synced lyrics
  }

  // Holds all the lyrics data, whether synced or unsynced
  interface LyricsData {
    isSynced: boolean;
    isRomanized: boolean; // Indicates if the lyrics have been romanized
    isTranslated: boolean; // Indicates if translations are available
    // isTranslated: boolean;
    // isJapanese: boolean;
    // isChinese: boolean;
    // isKorean: boolean;
    // isConvertedToRomaji: boolean;
    // isConvertedToPinyin: boolean;
    // isConvertedToRomaja: boolean;
    isReset: boolean;
    parsedLyrics: LyricLine[]; // Array of original lyric lines (both synced and unsynced)
    unparsedLyrics: string;
    offset?: number;
    originalLanguage?: string; // Language of the original lyrics (optional)
    translatedLanguages?: string[]; // Array of language codes of the translated lyrics (optional)
    copyright?: string;
  }

  interface SongLyrics {
    title: string;
    source: LyricsSource;
    lyricsType: LyricsTypes;
    link?: string;
    lyrics: LyricsData; // original and translated lyrics data
    isOfflineLyricsAvailable: boolean;
  }

  interface LyricsRequestTrackInfo {
    songTitle: string;
    songArtists?: string[];
    album?: string;
    songPath: string;
    duration: number;
  }

  // Lyrics frame types used by in-song metadata.
  type UnsynchronisedLyrics =
    | {
        language: string;
        text: string;
      }
    | undefined;

  type SynchronisedLyrics =
    | Array<{
        /**
         * 3 letter ISO 639-2 language code, for example: eng
         *
         * @see {@link https://id3.org/ISO%20639-2 ISO 639-2}
         */
        language: string;
        /** Absolute time unit used by the stored synced lyrics format. */
        timeStampFormat: number;
        /** Content type for the stored synced lyrics format. */
        contentType: number;
        /** Content descriptor */
        shortText?: string;
        synchronisedText: Array<{
          text: string;
          /** Absolute time in unit according to `timeStampFormat`. */
          timeStamp: number;
        }>;
      }>
    | undefined;

  interface LyricsMetadataFromShortText {
    copyright?: string;
  }

  // ? Song queue related types

  interface Queue {
    currentSongIndex: number | null;
    songIds: number[];
    queueBeforeShuffle?: number[];
    queueId?: string;
    queueType: QueueTypes;
  }

  interface QueuedSong {
    title: string;
    artists: string[];
    path: string;
    artworkPath: string;
    duration: number;
    songId: number;
  }

  type QueueTypes =
    | 'album'
    | 'playlist'
    | 'artist'
    | 'songs'
    | 'genre'
    | 'folder'
    | 'favorites'
    | 'history';

  interface QueueInfo {
    artworkPath: string;
    onlineArtworkPath?: string;
    title: string;
  }

  // ? User data related types

  type AppThemeWithoutSystem = 'dark' | 'light';

  type AppTheme = AppThemeWithoutSystem | 'system';

  type UserDataTypes =
    | 'theme'
    | 'language'
    | 'currentSong.songId'
    | 'currentSong.stoppedPosition'
    | 'volume.value'
    | 'volume.isMuted'
    | 'musicFolders'
    | 'defaultPage'
    | 'queue'
    | 'isShuffling'
    | 'isRepeating'
    | 'windowPositions.mainWindow'
    | 'windowPositions.miniPlayer'
    | 'windowDiamensions.mainWindow'
    | 'windowDiamensions.miniPlayer'
    | 'windowState'
    | 'recentSearches'
    | 'preferences.isMiniPlayerAlwaysOnTop'
    | 'preferences.autoLaunchApp'
    | 'preferences.hideWindowOnClose'
    | 'preferences.openWindowAsHiddenOnSystemStart'
    | 'preferences.saveLyricsInLrcFilesForSupportedSongs'
    | 'preferences.autoTranslateLyrics'
    | 'preferences.autoConvertLyrics'
    | 'preferences.enableDiscordRPC'
    | 'preferences.saveVerboseLogs'
    | 'customLrcFilesSaveLocation'
    | 'storageMetrics'
    | PageSortTypes;

  type AppUpdatesState =
    | 'UNKNOWN'
    | 'CHECKING'
    | 'LATEST'
    | 'OLD'
    | 'DOWNLOADING'
    | 'DOWNLOADED'
    | 'ERROR'
    | 'NO_NETWORK_CONNECTION';

  interface AppUpdateStatus {
    state: AppUpdatesState;
    latestVersion?: string;
    downloadProgress?: number;
    errorMessage?: string;
  }

  interface Blacklist {
    songBlacklist: number[];
    folderBlacklist: string[];
  }

  interface UserSettings {
    language: string;
    isDarkMode: boolean;
    useSystemTheme: boolean;
    autoLaunchApp: boolean;
    openWindowMaximizedOnStart: boolean;
    openWindowAsHiddenOnSystemStart: boolean;
    isMiniPlayerAlwaysOnTop: boolean;
    hideWindowOnClose: boolean;
    traySingleClickTogglesWindow: boolean;
    saveLyricsInLrcFilesForSupportedSongs: boolean;
    enableDiscordRPC: boolean;
    saveVerboseLogs: boolean;
    enableSmartAutoPlay: boolean;
    sendSongScrobblingDataToListenBrainz: boolean;
    sendNowPlayingSongDataToListenBrainz: boolean;
    sendSongFavoritesDataToListenBrainz: boolean;
    listenBrainzUsername: string | null;
    listenBrainzServerUrl: string | null;
    mainWindowX: number | null;
    mainWindowY: number | null;
    miniPlayerX: number | null;
    miniPlayerY: number | null;
    mainWindowWidth: number | null;
    mainWindowHeight: number | null;
    miniPlayerWidth: number | null;
    miniPlayerHeight: number | null;
    zoomFactor: number;
    windowState: WindowState;
    recentSearches: string[];
    customLrcFilesSaveLocation: string | null;
    uiPreferences: Preferences;
    sortingStates: SortingStates;
    filteringStates: FilteringStates;
    lyricsEditorSettings: LyricsEditorSettings;
  }

  type UserSettingsUpdate = Partial<
    Omit<
      UserSettings,
      'uiPreferences' | 'sortingStates' | 'filteringStates' | 'lyricsEditorSettings'
    >
  > & {
    uiPreferences?: Partial<Preferences>;
    sortingStates?: Partial<SortingStates>;
    filteringStates?: Partial<FilteringStates>;
    lyricsEditorSettings?: Partial<LyricsEditorSettings>;
  };

  interface UserData extends UserSettings {}

  type LanguageCodes = NoInfer<SupportedLanguageCode>;

  interface AppThemeData {
    isDarkMode: boolean;
    useSystemTheme: boolean;
  }

  interface WindowCordinates {
    x: number;
    y: number;
  }

  type WindowState = 'maximized' | 'normal' | 'minimized';
  interface MusicFolderData {
    path: string;
    stats?: {
      lastModifiedDate: Date;
      lastChangedDate: Date;
      fileCreatedDate: Date;
      lastParsedDate: Date;
    };
  }

  interface FolderStructure extends MusicFolderData {
    subFolders: FolderStructure[];
    noOfSongs?: number;
  }

  interface SavedFolderStructure extends FolderStructure {
    id: number;
    subFolders: SavedFolderStructure[];
  }

  interface MusicFolder extends FolderStructure {
    songIds: number[];
    isBlacklisted: boolean;
    subFolders: MusicFolder[];
  }

  interface SavedMusicFolder extends MusicFolder {
    id: number;
    subFolders: SavedMusicFolder[];
  }

  // ? LocalStorage related types

  interface Preferences {
    seekbarScrollInterval: number;
    isSongIndexingEnabled: boolean;
    doNotShowBlacklistSongConfirm: boolean;
    isReducedMotion: boolean;
    doNotVerifyWhenOpeningLinks: boolean;
    doNotShowHelpPageOnLyricsEditorStartUp: boolean;
    showSongRemainingTime: boolean;
    showArtistArtworkNearSongControls: boolean;
    disableBackgroundArtworks: boolean;
    noUpdateNotificationForNewUpdate: string;
    defaultPageOnStartUp: DefaultPages;
    enableArtworkFromSongCovers: boolean;
    shuffleArtworkFromSongCovers: boolean;
    removeAnimationsOnBatteryPower: boolean;
    isSimilaritySearchEnabled: boolean;
    lyricsAutomaticallySaveState: AutomaticallySaveLyricsTypes;
    showTrackNumberAsSongIndex: boolean;
    allowToPreventScreenSleeping: boolean;
    enableImageBasedDynamicThemes: boolean;
    autoTranslateLyrics: boolean;
    autoConvertLyrics: boolean;
    parsingWorkerCount: number;
    autoHidePlayerTitleBar: boolean;
    useTrueFullScreenInFullScreenPlayer: boolean;
  }

  interface CurrentSong {
    songId: number | null;
    stoppedPosition: number;
    playlistId?: string;
  }

  interface Volume {
    isMuted: boolean;
    value: number;
  }

  interface Playback {
    isShuffling: boolean;
    isRepeating: RepeatTypes;
    currentSong: CurrentSong;
    volume: Volume;
    playbackRate: number;
    selectedAudioDevice?: string;
  }

  type EqualizerBandFilters =
    | 'thirtyTwoHertzFilter'
    | 'sixtyFourHertzFilter'
    | 'hundredTwentyFiveHertzFilter'
    | 'twoHundredFiftyHertzFilter'
    | 'fiveHundredHertzFilter'
    | 'thousandHertzFilter'
    | 'twoThousandHertzFilter'
    | 'fourThousandHertzFilter'
    | 'eightThousandHertzFilter'
    | 'sixteenThousandHertzFilter';

  type EqualierPresetDropdownOptionValues =
    | 'custom'
    | 'flat'
    | 'acoustic'
    | 'bassBooster'
    | 'bassReducer'
    | 'classical'
    | 'club'
    | 'dance'
    | 'deep'
    | 'electronic'
    | 'hipHop'
    | 'jazz'
    | 'latin'
    | 'live'
    | 'loudness'
    | 'lounge'
    | 'metal'
    | 'piano'
    | 'pop'
    | 'reggae'
    | 'rnb'
    | 'rock'
    | 'ska'
    | 'smallSpeakers'
    | 'soft'
    | 'softRock'
    | 'spokenWord'
    | 'techno'
    | 'trebleBooster'
    | 'trebleReducer'
    | 'vocalBooster';

  interface Equalizer extends Record<EqualizerBandFilters, number> {
    thirtyTwoHertzFilter: number;
    sixtyFourHertzFilter: number;
    hundredTwentyFiveHertzFilter: number;
    twoHundredFiftyHertzFilter: number;
    fiveHundredHertzFilter: number;
    thousandHertzFilter: number;
    twoThousandHertzFilter: number;
    fourThousandHertzFilter: number;
    eightThousandHertzFilter: number;
    sixteenThousandHertzFilter: number;
    preAmpValue: number;
  }

  type EqualizerPresetsData = {
    title: EqualierPresetDropdownOptionValues;
    preset: Equalizer;
  }[];

  interface EqualizerPresetDropdownOptions extends DropdownOption<EqualierPresetDropdownOptionValues> {
    preset?: Equalizer;
  }

  interface IgnoredDuplicates {
    artists: number[];
    albums: number[];
    genres: number[];
  }

  interface SortingStates {
    songsPage?: SongSortTypes;
    artistsPage?: ArtistSortTypes;
    playlistsPage?: PlaylistSortTypes;
    albumsPage?: AlbumSortTypes;
    genresPage?: GenreSortTypes;
    musicFoldersPage?: FolderSortTypes;
    playlistDetailPage?: SongSortTypes;
    albumDetailPage?: SongSortTypes;
    genreDetailPage?: SongSortTypes;
    artistDetailPage?: SongSortTypes;
    folderDetailPage?: SongSortTypes;
    perItem?: Record<string, SongSortTypes>;
  }

  interface FilteringStates {
    songsPage?: SongFilterTypes;
    artistsPage?: ArtistFilterTypes;
    playlistDetailPage?: SongFilterTypes;
    genreDetailPage?: SongFilterTypes;
    folderDetailPage?: SongFilterTypes;
    perItem?: Record<string, SongFilterTypes>;
  }

  interface LyricsEditorSettings {
    offset: number;
    editNextAndCurrentStartAndEndTagsAutomatically: boolean;
  }

  type ShortcutActionId =
    | 'playPause'
    | 'toggleMute'
    | 'nextSong'
    | 'prevSong'
    | 'tenSecondsForward'
    | 'tenSecondsBackward'
    | 'upVolume'
    | 'downVolume'
    | 'toggleShuffle'
    | 'toggleRepeat'
    | 'toggleFavorite'
    | 'toggleDislike'
    | 'upPlaybackRate'
    | 'downPlaybackRate'
    | 'resetPlaybackRate'
    | 'openAppShortcutsPrompt'
    | 'goHome'
    | 'goBack'
    | 'goForward'
    | 'openMiniPlayer'
    | 'goToLyrics'
    | 'goToQueue'
    | 'goToSearch'
    | 'selectMultipleItems'
    | 'playNextLyricsLine'
    | 'playPrevLyricsLine'
    | 'selectNextLyricsLine'
    | 'selectPrevLyricsLine'
    | 'selectCustomLyricsLine'
    | 'toggleTheme'
    | 'toggleMiniPlayerAlwaysOnTop'
    | 'reload'
    | 'openDevtools';

  type ShortcutOverrides = Partial<Record<ShortcutActionId, string[]>>;

  interface Shortcut {
    id: ShortcutActionId;
    label: string;
    keys: string[];
  }

  interface ShortcutCategory {
    shortcutCategoryTitle: string;
    shortcuts: Shortcut[];
  }

  type ShortcutCategoryList = ShortcutCategory[];

  interface PlayerQueueMetadata {
    queueId?: string;
    queueType?: QueueTypes;
  }

  type QueueEventType =
    | 'positionChange'
    | 'queueChange'
    | 'songAdded'
    | 'songRemoved'
    | 'queueCleared'
    | 'queueReplaced'
    | 'shuffled'
    | 'restored'
    | 'metadataChange';

  type QueueEventCallback<T = unknown> = (data: T) => void;

  interface QueueEventData {
    positionChange: {
      oldPosition: number;
      newPosition: number;
      currentSongId: number | null;
    };
    queueChange: { queue: number[]; length: number };
    songAdded: { songId: number; position: number };
    songRemoved: { songId: number; position: number };
    queueCleared: Record<string, never>;
    queueReplaced: {
      oldQueue: number[];
      newQueue: number[];
      newPosition: number;
    };
    shuffled: {
      originalQueue: number[];
      shuffledQueue: number[];
      positions: number[];
    };
    restored: { restoredQueue: number[] };
    metadataChange: { queueId?: string; queueType?: QueueTypes };
  }

  interface PlayerQueueJson {
    songIds: number[];
    position: number;
    queueBeforeShuffle?: number[];
    metadata?: PlayerQueueMetadata;
  }

  // ? Playlists related types

  interface SavablePlaylist {
    playlistId: number;
    name: string;
    /** Song ids of the songs in the playlist */
    songs: number[];
    createdDate: Date;
    isArtworkAvailable: boolean;
  }

  interface Playlist extends SavablePlaylist {
    artworkPaths: ArtworkPaths;
  }

  // ? Genre related types

  interface SavableGenre {
    genreId: number;
    name: string;
    songs: {
      title: string;
      songId: number;
    }[];
    artworkName?: string;
    paletteId?: string;
  }

  interface Genre extends SavableGenre {
    artworkPaths: ArtworkPaths;
    paletteData?: PaletteData;
  }

  // ? Albums related types

  interface SavableAlbum {
    albumId: number;
    title: string;
    mbid?: string;
    artists?: {
      name: string;
      artistId: number;
    }[];
    songs: {
      title: string;
      songId: number;
    }[];
    year?: number;
    artworkName?: string;
  }

  interface Album extends SavableAlbum {
    artworkPaths: ArtworkPaths;
  }

  // ? Artists related types

  interface SavableArtist {
    artistId: number;
    mbid?: string;
    songs: {
      title: string;
      songId: number;
    }[];
    albums?: {
      title: string;
      albumId: number;
    }[];
    name: string;
    isAFavorite: boolean;
    artworkName?: string;
    onlineArtworkPaths?: OnlineArtistArtworks;
  }

  interface Artist extends SavableArtist {
    artworkPaths: ArtworkPaths;
  }

  interface Tag {
    name: string;
    url?: string;
    count?: number;
  }

  interface ListenBrainzStats {
    totalListenCount?: number;
    totalUserCount?: number;
  }

  interface ListenBrainzSessionStatus {
    isConnected: boolean;
    username?: string;
    serverUrl: string;
    isOfficialServer: boolean;
  }

  interface SimilarArtist {
    name: string;
    mbid?: string;
    url: string;
    score?: number;
    artistData?: Artist;
  }

  interface SimilarArtistInfo {
    availableArtists: SimilarArtist[];
    unAvailableArtists: SimilarArtist[];
  }

  interface OnlineAlbumInfo {
    mbid?: string;
    tags?: Tag[];
    stats?: ListenBrainzStats;
    listenBrainzUrl?: string;
    musicBrainzUrl?: string;
  }

  interface SimilarTrack {
    title: string;
    artists: string[];
    mbid?: string;
    url: string;
    score?: number;
    songData?: SongData;
  }

  interface SimilarTracksOutput {
    availableTracks: SimilarTrack[];
    unAvailableTracks: SimilarTrack[];
    tags?: Tag[];
    stats?: ListenBrainzStats;
  }

  interface ArtistInfo extends Artist {
    artistPalette?: NodeVibrantPalette;
    similarArtists?: SimilarArtistInfo;
    tags?: Tag[];
    stats?: ListenBrainzStats;
    listenBrainzUrl?: string;
    musicBrainzUrl?: string;
  }

  interface ArtistInfoFromNet {
    artistArtworks?: OnlineArtistArtworks;
    artistPalette?: PaletteData;
    similarArtists?: SimilarArtistInfo;
    tags?: Tag[];
    stats?: ListenBrainzStats;
    listenBrainzUrl?: string;
    musicBrainzUrl?: string;
  }

  interface OnlineArtistArtworks {
    picture_small: string;
    picture_medium: string;
    picture_xl?: string;
  }

  //  ? Storage related types

  interface AppDataStorageMetrics {
    appDataSize: number;
    artworkCacheSize: number;
    tempArtworkCacheSize: number;
    totalArtworkCacheSize: number;
    logSize: number;
    databaseSize: number;
    totalKnownItemsSize: number;
    otherSize: number;
  }

  interface StorageMetrics {
    rootSizes: { freeSpace: number; size: number };
    remainingSize: number;
    appFolderSize: number;
    appDataSizes: AppDataStorageMetrics;
    totalSize: number;
    generatedDate: string;
  }

  interface DatabaseMetrics {
    songCount: number;
    artistCount: number;
    albumCount: number;
    genreCount: number;
    playlistCount: number;
  }

  // ? Search related types

  type SearchFilters = 'All' | 'Artists' | 'Albums' | 'Songs' | 'Playlists' | 'Genres';

  interface SearchResult {
    songs: SongData[];
    artists: Artist[];
    albums: Album[];
    playlists: Playlist[];
    genres: Genre[];
    availableResults: string[];
  }

  // ? Prompt menu related types

  interface PromptMenuData {
    prompt: ReactNode;
    className?: string;
    isOneTime?: boolean;
  }
  interface PromptMenuNavigationHistoryData {
    isVisible: boolean;
    prompts: PromptMenuData[];
    currentActiveIndex: number;
  }

  // ? Notification panel related

  type DefaultCodes = 'SUCCESS' | 'FAILURE' | 'LOADING' | 'INFO';

  type ErrorCodes =
    | 'SONG_NOT_FOUND'
    | 'ARTISTS_NOT_FOUND'
    | 'EMPTY_SONG_ARRAY'
    | 'EMPTY_USERDATA'
    | 'DATA_FILE_ERROR'
    | 'EMPTY_BLACKLIST'
    | 'SONG_DATA_SEND_FAILED'
    | 'NO_BLACKLISTED_SONG_IN_GIVEN_PATH'
    | 'CREATE_TEMP_ARTWORK_FAILED'
    | 'READING_MODIFICATIONS_FAILED'
    | 'FOLDER_MODIFICATIONS_CHECK_FAILED'
    | 'SONG_EXT_NOT_SUPPORTED_FOR_LYRICS_SAVES'
    | 'RESET_FAILED'
    | 'MUSIC_FOLDER_DELETED'
    | 'EMPTY_MUSIC_FOLDER_DELETED'
    | 'OPEN_SONG_IN_EXPLORER_FAILED'
    | 'LYRICS_FIND_FAILED'
    | 'LYRICS_TRANSLATION_FAILED'
    | 'LYRICS_CONVERT_FAILED'
    | 'RESET_CONVERTED_LYRICS_FAILED'
    | 'METADATA_UPDATE_FAILED'
    | 'DESTINATION_NOT_SELECTED'
    | 'ARTWORK_SAVE_FAILED'
    | 'APPDATA_EXPORT_FAILED'
    | 'PLAYLIST_EXPORT_FAILED'
    | 'APPDATA_IMPORT_FAILED'
    | 'APPDATA_IMPORT_FAILED_DUE_TO_MISSING_FILES'
    | 'PLAYLIST_IMPORT_FAILED'
    | 'PLAYLIST_IMPORT_FAILED_DUE_TO_SONGS_OUTSIDE_LIBRARY'
    | 'PLAYLIST_IMPORT_TO_EXISTING_PLAYLIST_FAILED'
    | 'PLAYLIST_CREATION_FAILED'
    | 'PLAYLIST_IMPORT_FAILED_DUE_TO_INVALID_FILE_DATA'
    | 'PLAYLIST_IMPORT_FAILED_DUE_TO_INVALID_FILE_EXTENSION'
    | 'PLAYLIST_NOT_FOUND'
    | 'SONG_REPARSE_FAILED'
    | 'WHITELISTING_FOLDER_FAILED_DUE_TO_BLACKLISTED_PARENT_FOLDER'
    | 'WHITELISTING_SONG_FAILED_DUE_TO_BLACKLISTED_DIRECTORY'
    | 'UNSUPPORTED_FILE_EXTENSION';

  type MessageCodes =
    | DefaultCodes
    | ErrorCodes
    | 'SONG_LIKE'
    | 'SONG_DISLIKE'
    | 'ARTIST_LIKE'
    | 'ARTIST_DISLIKE'
    | 'PROMPT_CLOSED_BEFORE_INPUT'
    | 'PARSE_FAILED'
    | 'PARSE_SUCCESSFUL'
    | 'SONG_DELETED'
    | 'NO_NETWORK_CONNECTION'
    | 'NETWORK_DISCONNECTED'
    | 'NETWORK_CONNECTED'
    | 'APP_THEME_CHANGE'
    | 'PLAYBACK_FROM_UNKNOWN_SOURCE'
    | 'AUDIO_PARSING_PROCESS_UPDATE'
    | 'SONG_PALETTE_GENERATING_PROCESS_UPDATE'
    | 'AUDIO_FEATURE_INDEXING_PROGRESS'
    | 'AUDIO_FEATURE_INDEXING_FAST_PROGRESS'
    | 'AUDIO_FEATURE_INDEXING_PAUSED'
    | 'GENRE_PALETTE_GENERATING_PROCESS_UPDATE'
    | 'SONG_REMOVE_PROCESS_UPDATE'
    | 'NO_MORE_SONG_PALETTES'
    | 'NO_MORE_GENRE_PALETTES'
    | 'SONG_BLACKLISTED'
    | 'SONG_WHITELISTED'
    | 'FOLDER_BLACKLISTED'
    | 'FOLDER_WHITELISTED'
    | 'APP_UPDATE_AVAILABLE'
    | 'APP_UPDATE_NOT_AVAILABLE'
    | 'APP_UPDATE_PROGRESS'
    | 'APP_UPDATE_DOWNLOADED'
    | 'APP_UPDATE_ERROR'
    | 'PENDING_METADATA_UPDATES_SAVED'
    | 'FOLDER_PARSED_FOR_DIRECTORIES'
    | 'RESET_SUCCESSFUL'
    | 'LYRICS_SAVE_QUEUED'
    | 'LYRICS_SAVED_IN_LRC_FILE'
    | 'PENDING_LYRICS_SAVED'
    | 'LYRICS_TRANSLATION_SUCCESS'
    | 'LYRICS_TRANSLATION_TO_SAME_SOURCE_LANGUAGE'
    | 'LYRICS_CONVERT_SUCCESS'
    | 'RESET_CONVERTED_LYRICS_SUCCESS'
    | 'ENCRYPTION_UNAVAILABLE'
    | 'LISTENBRAINZ_LOGIN_SUCCESS'
    | 'LISTENBRAINZ_LOGIN_FAILED'
    | 'LISTENBRAINZ_DISCONNECTED'
    | 'APPDATA_EXPORT_STARTED'
    | 'APPDATA_IMPORT_STARTED'
    | 'APPDATA_EXPORT_SUCCESS'
    | 'APPDATA_IMPORT_SUCCESS'
    | 'APPDATA_IMPORT_SUCCESS_WITH_PENDING_RESTART'
    | 'PLAYLIST_EXPORT_SUCCESS'
    | 'PLAYLIST_IMPORT_SUCCESS'
    | 'PLAYLIST_RENAME_SUCCESS'
    | 'PLAYLIST_RENAME_FAILED'
    | 'PLAYLIST_IMPORT_TO_EXISTING_PLAYLIST'
    | 'SONG_REPARSE_SUCCESS'
    | 'ADDED_SONGS_TO_PLAYLIST'
    | 'ARTWORK_SAVED'
    | 'RESYNC_SUCCESSFUL'
    | 'QUEUE_RESTARTED_FROM_TOP';

  interface MessageToRendererData extends Record<string, unknown> {
    total?: number;
    value?: number;
  }

  type MessageToRendererProps = {
    messageCode: MessageCodes;
    data?: MessageToRendererData;
  };

  interface NotificationPanelData {
    notifications: AppNotification[];
    // notificationsMap: Map<string, AppNotification>;
  }

  type NotificationTypes = 'DEFAULT' | 'WITH_PROGRESS_BAR';

  interface AppNotification {
    duration?: number;
    id: string;
    order?: number;
    content: ReactNode;
    icon?: ReactElement;
    iconName?: string;
    iconClassName?: string;
    buttons?: ButtonProps[];
    type?: NotificationTypes;
    progressBarData?: {
      total: number;
      value: number;
    };
  }

  // ? Navigation History related data

  interface NavigationHistory {
    pageTitle: PageTitles;
    data?: PageData;
    onPageChange?: (changedPageTitle: PageTitles, changedPageData?: PageData) => void;
  }

  interface PageData<R = unknown> extends Record<string, R> {
    scrollTopOffset?: number;
    isLowResponseRequired?: boolean;
    preventScreenSleeping?: boolean;
  }

  // ? Navigation History related data

  interface MultipleSelectionData {
    isEnabled: boolean;
    multipleSelections: number[];
    selectionType?: QueueTypes;
  }

  // ? Context menu related related types

  interface ContextMenuAdditionalData {
    title: string;
    artworkPath: string;
    artworkClassName?: string;
    subTitle?: string;
    subTitle2?: string;
    button?: ReactElement;
  }

  interface ContextMenuData {
    isVisible: boolean;
    data?: ContextMenuAdditionalData;
    menuItems: ContextMenuItem[];
    pageX: number;
    pageY: number;
    isHoverTriggered?: boolean;
  }

  interface ContextMenuItem {
    label: string;
    class?: string;
    iconName?: string;
    iconClassName?: string;
    isContextMenuItemSeperator?: boolean;
    innerContextMenus?: ContextMenuItem[];
    handlerFunction: null | (() => void);
    isDisabled?: boolean;
  }

  // ? Data sorting related types

  type PageSortTypes =
    | 'sortingStates.songsPage'
    | 'sortingStates.artistsPage'
    | 'sortingStates.playlistsPage'
    | 'sortingStates.albumsPage'
    | 'sortingStates.genresPage'
    | 'sortingStates.playlistDetailPage'
    | 'sortingStates.albumDetailPage'
    | 'sortingStates.genreDetailPage'
    | 'sortingStates.artistDetailPage';

  type SongFilterTypes =
    | 'notSelected'
    | 'blacklistedSongs'
    | 'whitelistedSongs'
    | 'favorites'
    | 'nonFavorites'
    | 'dislikedSongs'
    | 'nonDislikedSongs';

  type SongSortTypes = (typeof songSortTypes)[number];

  type ArtistFilterTypes = 'notSelected' | 'favorites';

  type ArtistSortTypes =
    | 'aToZ'
    | 'zToA'
    | 'noOfSongsAscending'
    | 'noOfSongsDescending'
    | 'mostLovedAscending'
    | 'mostLovedDescending';

  type PlaylistSortTypes = 'aToZ' | 'zToA' | 'noOfSongsAscending' | 'noOfSongsDescending';

  type AlbumSortTypes = 'aToZ' | 'zToA' | 'noOfSongsAscending' | 'noOfSongsDescending';

  type GenreSortTypes = 'aToZ' | 'zToA' | 'noOfSongsAscending' | 'noOfSongsDescending';

  type FolderSortTypes =
    | 'aToZ'
    | 'zToA'
    | 'noOfSongsAscending'
    | 'noOfSongsDescending'
    | 'blacklistedFolders'
    | 'whitelistedFolders';

  // ? App pages related types

  type DefaultPages =
    | 'Songs'
    | 'Home'
    | 'Artists'
    | 'Albums'
    | 'Playlists'
    | 'Folders'
    | 'Search'
    | 'Genres';

  type PageTitles =
    | DefaultPages
    | 'Settings'
    | 'Lyrics'
    | 'SongInfo'
    | 'ArtistInfo'
    | 'AlbumInfo'
    | 'PlaylistInfo'
    | 'GenreInfo'
    | 'MusicFolderInfo'
    | 'CurrentQueue'
    | 'SongTagsEditor'
    | 'LyricsEditor'
    | 'AllSearchResults';

  type PromiseFunctionReturn = Promise<{ success: boolean; message?: string }>;

  interface UnparsableSong {
    id: number;
    path: string;
    errorMessage: string;
    fileModifiedAt: string | Date;
    isDismissed: boolean;
    createdAt: string | Date;
    updatedAt: string | Date;
  }

  // ? Data updated event related types

  type DataUpdateEventTypes =
    | 'songs'
    | 'songs/newSong'
    | 'songs/updatedSong'
    | 'songs/deletedSong'
    | 'songs/artworks'
    | 'songs/palette'
    | 'songs/listeningData'
    | 'songs/listeningData/fullSongListens'
    | 'songs/listeningData/skips'
    | 'songs/listeningData/listens'
    | 'songs/listeningData/inNoOfPlaylists'
    | 'songs/likes'
    | 'songs/dislikes'
    | 'songs/lyrics'
    | 'songs/unparsableSongs'
    | 'artists'
    | 'artists/likes'
    | 'artists/newArtist'
    | 'artists/updatedArtist'
    | 'artists/deletedArtist'
    | 'artists/artworks'
    | 'albums'
    | 'albums/newAlbum'
    | 'albums/updatedAlbum'
    | 'albums/deletedAlbum'
    | 'genres'
    | 'genres/newGenre'
    | 'genres/updatedGenre'
    | 'genres/deletedGenre'
    | 'genres/backgroundColor'
    | 'playlists'
    | 'playlists/newPlaylist'
    | 'playlists/updatedPlaylist'
    | 'playlists/deletedPlaylist'
    | 'playlists/history'
    | 'playlists/favorites'
    | 'playlists/newSong'
    | 'playlists/deletedSong'
    | 'userData'
    | 'userData/theme'
    | 'userData/currentSong'
    | 'userData/recentlyPlayedSongs'
    | 'userData/volume'
    | 'userData/queue'
    | 'userData/musicFolder'
    | 'userData/windowPosition'
    | 'userData/windowDiamension'
    | 'userData/recentSearches'
    | 'userData/sortingStates'
    | 'settings/preferences'
    | 'blacklist'
    | 'blacklist/songBlacklist'
    | 'blacklist/folderBlacklist';

  interface DataUpdateEvent {
    dataType: DataUpdateEventTypes;
    eventData: { data?: number[]; message?: string }[];
  }

  interface DetailAvailableEvent<DetailType> extends Event {
    detail: DetailType;
  }

  // ? Logs related types

  interface ErrorLogData {
    os: {
      architecture: string;
      cpu: string;
      platform: NodeJS.Platform;
      os: string;
      totalMemory: number;
    };
    logs: ErrorLog[];
  }

  interface ErrorLog {
    time: string;
    error: {
      name: string;
      message: string;
      stack?: string;
    };
  }

  interface LogsData {
    logs: string[];
  }

  // ? SongTags related types
  type SongTagsAlbumData = {
    title: string;
    albumId?: number;
    noOfSongs?: number;
    artists?: string[];
    artworkPath?: string;
  };

  type SongTagsArtistData = {
    artistId?: number;
    name: string;
    artworkPath?: string;
    onlineArtworkPaths?: OnlineArtistArtworks;
  };

  type SongTagsGenreData = {
    genreId?: number;
    name: string;
    artworkPath?: string;
  };

  interface SongTags {
    title: string;
    artists?: SongTagsArtistData[];
    albumArtists?: SongTagsArtistData[];
    albums?: SongTagsAlbumData[];
    trackNumber?: number;
    releasedYear?: number;
    genres?: SongTagsGenreData[];
    composer?: string;
    synchronizedLyrics?: string;
    unsynchronizedLyrics?: string;
    artworkPath?: string;
    duration: number;
    isLyricsSavePending?: boolean;
    isMetadataSavePending?: boolean;
  }

  interface SongOutsideLibraryData {
    title: string;
    songId: number;
    duration: number;
    path: string;
    artworkPath?: string;
  }

  interface NodeID3Tags {
    synchronisedLyrics?: SynchronisedLyrics;
    unsynchronisedLyrics?: UnsynchronisedLyrics;
    image: string;
  }

  // ? Release notes related types

  export interface Changelog {
    latestVersion: LatestAppVersion;
    versions: AppVersion[];
  }

  export interface LatestAppVersion {
    version: string;
    phase: string;
    releaseDate: string;
    artwork?: string;
    importantNotes?: string[];
  }

  export interface AppVersion {
    version: string;
    releaseDate: string;
    importantNotes?: string[];
    artwork?: string;
    notes: ChangelogNoteTypes;
  }

  export interface ChangelogNoteTypes {
    new: ChangelogNote[];
    fixed: ChangelogNote[];
    knownIssues: ChangelogNote[];
    developerUpdates: ChangelogNote[];
  }

  export interface ChangelogNote {
    note: string;
  }

  interface UpdateSongDataResult {
    success: boolean;
    reason?: string;
    updatedData?: AudioPlayerData;
  }

  // ? Song metadata results related types

  export type SongMetadataSource = 'GENIUS' | 'DEEZER' | 'ITUNES';

  interface SongMetadataResultFromInternet {
    title: string;
    artists: string[];
    album?: string;
    genres?: string[];
    duration?: number;
    artworkPaths: string[];
    releasedYear?: number;
    language?: string;
    lyrics?: string;
    source: SongMetadataSource;
    sourceId: string;
  }

  type ArtAssetKeys =
    | 'nora_logo'
    | 'song_artwork'
    | 'album_artwork'
    | 'favorites_artwork'
    | 'genre_artwork'
    | 'playlist_artwork';

  interface SearchUrlParams {
    scrollTopOffset?: number;
  }

  interface LyricData {
    text: string | Omit<SyncedLyricsLineWord, 'unparsedText'>[];
    start?: number;
    end?: number;
  }

  interface LyricsLineData {
    text: string;
    start?: number;
    end?: number;
    unparsedText?: string;
    isActive: boolean;
  }

  interface EditingLyricsLineData {
    text: string | LyricsLineData[];
    start?: number;
    end?: number;
  }
  interface ExtendedEditingLyricsLineData extends EditingLyricsLineData {
    index: number;
    isActive: boolean;
  }

  type Routes = 'lyrics-editor';
  type LyricsEditorRouteState = { songId: number; lyrics?: LyricData[] };
  interface RouteStates {
    'lyrics-editor': LyricsEditorRouteState;
  }

  type DB = typeof db;
  type DBTransaction = Parameters<Parameters<DB['transaction']>[0]>[0];
  const __APP_BUILD_TIME__: string;
}
