export const DEFAULT_UI_PREFERENCES: Preferences = {
  seekbarScrollInterval: 5,
  isSongIndexingEnabled: false,
  disableBackgroundArtworks: true,
  doNotShowBlacklistSongConfirm: false,
  doNotVerifyWhenOpeningLinks: false,
  isReducedMotion: false,
  showArtistArtworkNearSongControls: false,
  showSongRemainingTime: false,
  noUpdateNotificationForNewUpdate: '',
  defaultPageOnStartUp: 'Home',
  enableArtworkFromSongCovers: false,
  shuffleArtworkFromSongCovers: false,
  removeAnimationsOnBatteryPower: false,
  isSimilaritySearchEnabled: true,
  lyricsAutomaticallySaveState: 'NONE',
  showTrackNumberAsSongIndex: true,
  allowToPreventScreenSleeping: true,
  enableImageBasedDynamicThemes: false,
  doNotShowHelpPageOnLyricsEditorStartUp: false,
  autoTranslateLyrics: false,
  autoConvertLyrics: false,
  parsingWorkerCount: 4,
  autoHidePlayerTitleBar: true,
  useTrueFullScreenInFullScreenPlayer: true
};

export const DEFAULT_SORTING_STATES: SortingStates = {
  albumsPage: 'aToZ',
  artistsPage: 'aToZ',
  genresPage: 'aToZ',
  playlistsPage: 'aToZ',
  songsPage: 'aToZ',
  musicFoldersPage: 'aToZ',
  playlistDetailPage: 'addedOrder',
  albumDetailPage: 'trackNoDescending',
  genreDetailPage: 'aToZ',
  artistDetailPage: 'aToZ',
  folderDetailPage: 'aToZ'
};

export const DEFAULT_FILTERING_STATES: FilteringStates = {
  songsPage: 'notSelected',
  artistsPage: 'notSelected',
  playlistDetailPage: 'notSelected',
  genreDetailPage: 'notSelected',
  folderDetailPage: 'notSelected'
};

export const DEFAULT_LYRICS_EDITOR_SETTINGS: LyricsEditorSettings = {
  offset: 0,
  editNextAndCurrentStartAndEndTagsAutomatically: true
};

export const DEFAULT_EQUALIZER_PRESET: Equalizer = {
  thirtyTwoHertzFilter: 0,
  sixtyFourHertzFilter: 0,
  hundredTwentyFiveHertzFilter: 0,
  twoHundredFiftyHertzFilter: 0,
  fiveHundredHertzFilter: 0,
  thousandHertzFilter: 0,
  twoThousandHertzFilter: 0,
  fourThousandHertzFilter: 0,
  eightThousandHertzFilter: 0,
  sixteenThousandHertzFilter: 0,
  preAmpValue: 0
};
