import { defineRelations, type SQL, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar
} from 'drizzle-orm/pg-core';

import {
  DEFAULT_FILTERING_STATES,
  DEFAULT_LYRICS_EDITOR_SETTINGS,
  DEFAULT_SORTING_STATES,
  DEFAULT_UI_PREFERENCES
} from '../../common/userSettingsDefaults';

// ============================================================================
// Shared Column Helpers
// ============================================================================

const createdAtColumn = () => ({
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
});

const updatedAtColumn = () => ({
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull()
});

const timestamps = () => ({
  ...createdAtColumn(),
  ...updatedAtColumn()
});

// ============================================================================
// Data types
// ============================================================================

// Case-insensitive text type for fuzzy search support
export const citext = customType<{
  data: string;
}>({
  dataType() {
    return `citext`;
  }
});

// PostgreSQL cube type for multi-dimensional acoustic vector similarity
export const cube = customType<{
  data: string | number[];
  driverData: string;
}>({
  dataType() {
    return 'cube';
  },
  toDriver(value: string | number[]): string {
    if (Array.isArray(value)) {
      return `(${value.join(',')})`;
    }
    return value;
  },
  fromDriver(value: string): string {
    return value;
  }
});

// ============================================================================
// Enums
// ============================================================================
export const artworkSourceEnum = pgEnum('artwork_source', ['LOCAL', 'REMOTE']);
export const swatchTypeEnum = pgEnum('swatch_type', [
  'VIBRANT',
  'LIGHT_VIBRANT',
  'DARK_VIBRANT',
  'MUTED',
  'LIGHT_MUTED',
  'DARK_MUTED'
]);
export const repeatModeEnum = pgEnum('repeat_mode', ['false', 'repeat', 'repeat-1']);
export const windowStateEnum = pgEnum('window_state', ['normal', 'maximized', 'minimized']);
export const songReactionEnum = pgEnum('song_reaction', ['neutral', 'liked', 'disliked']);
export const listenbrainzOperationTypeEnum = pgEnum('listenbrainz_operation_type', [
  'listen',
  'feedback_love',
  'feedback_unlove',
  'feedback_hate'
]);
export const listenbrainzQueueStatusEnum = pgEnum('listenbrainz_queue_status', [
  'pending',
  'sending',
  'failed'
]);

// ============================================================================
// Tables
// ============================================================================
export const artists = pgTable(
  'artists',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    name: varchar('name', { length: 1024 }).notNull(),
    // Generated column: case-insensitive text for searches (using citext type)
    nameCI: citext('name_ci').generatedAlwaysAs((): SQL => sql`${artists.name}::citext`),
    mbid: varchar('mbid', { length: 64 }),
    isFavorite: boolean('is_favorite').notNull().default(false),
    ...timestamps()
  },
  (t) => [
    // Index for name-based lookups and sorting (aToZ, zToA)
    index('idx_artists_name').on(t.name.asc()),
    // Index for case-insensitive exact matches
    index('idx_artists_name_ci').on(t.nameCI.asc()),
    // GIN index for fuzzy matching with pg_trgm trigram operator
    index('idx_artists_name_ci_trgm').using('gin', t.nameCI.op('gin_trgm_ops')),
    index('idx_artists_is_favorite')
      .on(t.isFavorite)
      .where(sql`${t.isFavorite} = true`),
    index('idx_artists_mbid')
      .on(t.mbid)
      .where(sql`${t.mbid} IS NOT NULL`)
  ]
);

export const musicFolders = pgTable(
  'music_folders',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    path: text('path').notNull().unique(),
    name: varchar('name', { length: 512 }).notNull(),
    isRoot: boolean('is_root').notNull().default(false),
    isBlacklisted: boolean('is_blacklisted').notNull().default(false),
    isBlacklistedUpdatedAt: timestamp('is_blacklisted_updated_at', {
      withTimezone: true
    })
      .notNull()
      .defaultNow(),
    ...timestamps()
  },
  (t) => [
    index('idx_music_folders_is_root')
      .on(t.isRoot)
      .where(sql`${t.isRoot} = true`),
    index('idx_music_folders_is_blacklisted')
      .on(t.isBlacklisted)
      .where(sql`${t.isBlacklisted} = true`)
  ]
);

export const songs = pgTable(
  'songs',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    title: varchar('title', { length: 4096 }).notNull(),
    // Generated column: case-insensitive text for searches (using citext type)
    titleCI: citext('title_ci').generatedAlwaysAs((): SQL => sql`${songs.title}::citext`),
    duration: doublePrecision('duration').notNull(),
    skipCount: integer('skip_count').notNull().default(0),
    path: text('path').notNull().unique(),
    reaction: songReactionEnum('reaction').notNull().default('neutral'),
    sampleRate: integer('sample_rate'),
    bitRate: integer('bit_rate'),
    noOfChannels: integer('no_of_channels'),
    year: integer('year'),
    diskNumber: integer('disk_number'),
    trackNumber: integer('track_number'),
    mbid: varchar('mbid', { length: 64 }),
    bpm: integer('bpm'),
    initialKey: varchar('initial_key', { length: 32 }),
    replayGainTrackGain: doublePrecision('replay_gain_track_gain'),
    replayGainTrackPeak: doublePrecision('replay_gain_track_peak'),
    grouping: varchar('grouping', { length: 512 }),
    publisher: varchar('publisher', { length: 512 }),
    isCompilation: boolean('is_compilation').notNull().default(false),
    bitsPerSample: integer('bits_per_sample'),
    isrc: varchar('isrc', { length: 64 }),
    folderId: integer('folder_id').references(() => musicFolders.id, {
      onDelete: 'set null',
      onUpdate: 'cascade'
    }),
    isBlacklisted: boolean('is_blacklisted').notNull().default(false),
    isBlacklistedUpdatedAt: timestamp('is_blacklisted_updated_at', {
      withTimezone: true
    })
      .notNull()
      .defaultNow(),
    reactionUpdatedAt: timestamp('reaction_updated_at', {
      withTimezone: true
    })
      .notNull()
      .defaultNow(),
    fileCreatedAt: timestamp('file_created_at', { withTimezone: true }).notNull(),
    fileModifiedAt: timestamp('file_modified_at', { withTimezone: true }).notNull(),
    ...timestamps()
  },
  (t) => [
    check('chk_songs_duration_non_negative', sql`${t.duration} >= 0`),
    check('chk_songs_skip_count_non_negative', sql`${t.skipCount} >= 0`),
    // Essential indexes for title lookup, fuzzy search, folder joins, and recency
    index('idx_songs_title').on(t.title.asc()),
    index('idx_songs_title_ci').on(t.titleCI.asc()),
    index('idx_songs_title_ci_trgm').using('gin', t.titleCI.op('gin_trgm_ops')),
    index('idx_songs_folder_id').on(t.folderId),
    index('idx_songs_created_at').on(t.createdAt.desc()),
    index('idx_songs_file_created_at').on(t.fileCreatedAt.desc()),
    index('idx_songs_file_modified_at').on(t.fileModifiedAt.desc()),
    // Partial indexes for low-cardinality enums/booleans & nullable MBID
    index('idx_songs_liked_updated_at')
      .on(t.reactionUpdatedAt.desc())
      .where(sql`${t.reaction} = 'liked'`),
    index('idx_songs_disliked_updated_at')
      .on(t.reactionUpdatedAt.desc())
      .where(sql`${t.reaction} = 'disliked'`),
    index('idx_songs_is_blacklisted')
      .on(t.isBlacklisted)
      .where(sql`${t.isBlacklisted} = true`),
    index('idx_songs_mbid')
      .on(t.mbid)
      .where(sql`${t.mbid} IS NOT NULL`)
  ]
);

export const artworks = pgTable(
  'artworks',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    path: text('path').notNull(),
    source: artworkSourceEnum('source').notNull().default('LOCAL'),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    ...timestamps()
  },
  (t) => [
    check('chk_artworks_dimensions_non_negative', sql`${t.width} >= 0 AND ${t.height} >= 0`),
    index('idx_artworks_path').on(t.path),
    // Composite index for source + dimension queries (also covers source-only lookups)
    index('idx_artworks_source_dimensions').on(t.source, t.width, t.height)
  ]
);

export const palettes = pgTable('palettes', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  artworkId: integer('artwork_id')
    .notNull()
    .unique()
    .references(() => artworks.id, {
      onDelete: 'cascade',
      onUpdate: 'cascade'
    }),
  ...timestamps()
});

export const paletteSwatches = pgTable(
  'palette_swatches',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    population: integer('population').notNull(),
    hex: varchar('hex', { length: 9 }).notNull(),
    hsl: jsonb('hsl').$type<{ h: number; s: number; l: number }>().notNull(),
    swatchType: swatchTypeEnum('swatch_type').notNull().default('VIBRANT'),
    paletteId: integer('palette_id')
      .notNull()
      .references(() => palettes.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    ...timestamps()
  },
  (t) => [
    check('chk_palette_swatches_population_non_negative', sql`${t.population} >= 0`),
    // Enforces one swatch per type per palette and covers paletteId lookups
    uniqueIndex('uq_palette_swatches_palette_type').on(t.paletteId, t.swatchType)
  ]
);

export const albums = pgTable(
  'albums',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    title: varchar('title', { length: 255 }).notNull(),
    // Generated column: case-insensitive text for searches (using citext type)
    titleCI: citext('title_ci').generatedAlwaysAs((): SQL => sql`${albums.title}::citext`),
    mbid: varchar('mbid', { length: 64 }),
    year: integer('year'),
    ...timestamps()
  },
  (t) => [
    index('idx_albums_title').on(t.title.asc()),
    index('idx_albums_title_ci').on(t.titleCI.asc()),
    index('idx_albums_title_ci_trgm').using('gin', t.titleCI.op('gin_trgm_ops')),
    index('idx_albums_year').on(t.year.desc()),
    index('idx_albums_mbid')
      .on(t.mbid)
      .where(sql`${t.mbid} IS NOT NULL`)
  ]
);

export const genres = pgTable(
  'genres',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    name: varchar('name', { length: 255 }).notNull(),
    // Generated column: case-insensitive text for searches (using citext type)
    nameCI: citext('name_ci').generatedAlwaysAs((): SQL => sql`${genres.name}::citext`),
    ...timestamps()
  },
  (t) => [
    index('idx_genres_name').on(t.name.asc()),
    index('idx_genres_name_ci').on(t.nameCI.asc()),
    index('idx_genres_name_ci_trgm').using('gin', t.nameCI.op('gin_trgm_ops'))
  ]
);

export const playlists = pgTable(
  'playlists',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    name: varchar('name', { length: 255 }).notNull(),
    // Generated column: case-insensitive text for searches (using citext type)
    nameCI: citext('name_ci').generatedAlwaysAs((): SQL => sql`${playlists.name}::citext`),
    ...timestamps()
  },
  (t) => [
    index('idx_playlists_name').on(t.name.asc()),
    index('idx_playlists_name_ci').on(t.nameCI.asc()),
    index('idx_playlists_name_ci_trgm').using('gin', t.nameCI.op('gin_trgm_ops')),
    index('idx_playlists_created_at').on(t.createdAt.desc())
  ]
);

export const playEvents = pgTable(
  'play_events',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    playbackPercentage: doublePrecision('playback_percentage').notNull(),
    chosenByUser: boolean('chosen_by_user').notNull().default(false),
    songId: integer('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    ...createdAtColumn()
  },
  (t) => [
    check('chk_play_events_percentage_non_negative', sql`${t.playbackPercentage} >= 0`),
    index('idx_play_events_created_at').on(t.createdAt.desc()),
    // Composite index covers both songId-only and songId + createdAt queries
    index('idx_play_events_song_created').on(t.songId, t.createdAt.desc())
  ]
);

export const seekEvents = pgTable(
  'seek_events',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    position: doublePrecision('position').notNull(),
    songId: integer('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    ...createdAtColumn()
  },
  (t) => [
    check('chk_seek_events_position_non_negative', sql`${t.position} >= 0`),
    index('idx_seek_events_created_at').on(t.createdAt.desc()),
    index('idx_seek_events_song_created').on(t.songId, t.createdAt.desc())
  ]
);

export const skipEvents = pgTable(
  'skip_events',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    position: doublePrecision('position').notNull(),
    songId: integer('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    ...createdAtColumn()
  },
  (t) => [
    check('chk_skip_events_position_non_negative', sql`${t.position} >= 0`),
    index('idx_skip_events_created_at').on(t.createdAt.desc()),
    index('idx_skip_events_song_created').on(t.songId, t.createdAt.desc())
  ]
);

export const playHistory = pgTable(
  'play_history',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    songId: integer('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    ...createdAtColumn()
  },
  (t) => [
    index('idx_play_history_song_id').on(t.songId),
    index('idx_play_history_created_at').on(t.createdAt.desc())
  ]
);

export const userSettings = pgTable(
  'user_settings',
  {
    id: integer('id').primaryKey().default(1),

    // Language settings
    language: varchar('language', { length: 10 }).notNull().default('en'),

    // Theme settings (from AppThemeData)
    isDarkMode: boolean('is_dark_mode').notNull().default(true),
    useSystemTheme: boolean('use_system_theme').notNull().default(true),

    // Preferences
    autoLaunchApp: boolean('auto_launch_app').notNull().default(false),
    openWindowMaximizedOnStart: boolean('open_window_maximized_on_start').notNull().default(false),
    openWindowAsHiddenOnSystemStart: boolean('open_window_as_hidden_on_system_start')
      .notNull()
      .default(false),
    isMiniPlayerAlwaysOnTop: boolean('is_mini_player_always_on_top').notNull().default(false),
    hideWindowOnClose: boolean('hide_window_on_close').notNull().default(false),
    traySingleClickTogglesWindow: boolean('tray_single_click_toggles_window')
      .notNull()
      .default(false),
    saveLyricsInLrcFilesForSupportedSongs: boolean('save_lyrics_in_lrc_files_for_supported_songs')
      .notNull()
      .default(true),
    enableDiscordRPC: boolean('enable_discord_rpc').notNull().default(true),
    saveVerboseLogs: boolean('save_verbose_logs').notNull().default(false),
    enableSmartAutoPlay: boolean('enable_smart_auto_play').notNull().default(false),

    // ListenBrainz integration
    sendSongScrobblingDataToListenBrainz: boolean('send_song_scrobbling_data_to_listenbrainz')
      .notNull()
      .default(false),
    sendNowPlayingSongDataToListenBrainz: boolean('send_now_playing_song_data_to_listenbrainz')
      .notNull()
      .default(false),
    sendSongFavoritesDataToListenBrainz: boolean('send_song_favorites_data_to_listenbrainz')
      .notNull()
      .default(false),
    listenBrainzUsername: varchar('listenbrainz_username', { length: 255 }),
    listenBrainzToken: text('listenbrainz_token'),
    listenBrainzServerUrl: text('listenbrainz_server_url'),

    // Window positions
    mainWindowX: integer('main_window_x'),
    mainWindowY: integer('main_window_y'),
    miniPlayerX: integer('mini_player_x'),
    miniPlayerY: integer('mini_player_y'),

    // Window dimensions
    mainWindowWidth: integer('main_window_width'),
    mainWindowHeight: integer('main_window_height'),
    miniPlayerWidth: integer('mini_player_width'),
    miniPlayerHeight: integer('mini_player_height'),
    zoomFactor: doublePrecision('zoom_factor').notNull().default(0.8),

    // Window state
    windowState: windowStateEnum('window_state').notNull().default('normal'),

    // Recent searches
    recentSearches: jsonb('recent_searches').$type<string[]>().notNull().default([]),

    // Optional settings
    customLrcFilesSaveLocation: text('custom_lrc_files_save_location'),

    // UI Preferences, Sorting States & Lyrics Editor Settings (Migrated from localStorage)
    uiPreferences: jsonb('ui_preferences')
      .$type<Preferences>()
      .notNull()
      .default(DEFAULT_UI_PREFERENCES),
    sortingStates: jsonb('sorting_states')
      .$type<SortingStates>()
      .notNull()
      .default(DEFAULT_SORTING_STATES),
    filteringStates: jsonb('filtering_states')
      .$type<FilteringStates>()
      .notNull()
      .default(DEFAULT_FILTERING_STATES),
    lyricsEditorSettings: jsonb('lyrics_editor_settings')
      .$type<LyricsEditorSettings>()
      .notNull()
      .default(DEFAULT_LYRICS_EDITOR_SETTINGS),

    ...timestamps()
  },
  (t) => [
    check('chk_user_settings_singleton', sql`${t.id} = 1`),
    check('chk_user_settings_zoom_factor_positive', sql`${t.zoomFactor} > 0`)
  ]
);

// ============================================================================
// User Preferences Tables (Migrated from localStorage)
// ============================================================================
export const userKeyboardShortcuts = pgTable(
  'user_keyboard_shortcuts',
  {
    id: integer('id').primaryKey().default(1),
    shortcuts: jsonb('shortcuts').$type<ShortcutOverrides>().notNull().default({}),
    ...timestamps()
  },
  (t) => [check('chk_user_keyboard_shortcuts_singleton', sql`${t.id} = 1`)]
);

export const userEqualizerPreset = pgTable('user_equalizer_preset', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  presetName: varchar('preset_name', { length: 255 }).notNull().default('Default'),
  frequencyBands: jsonb('frequency_bands').$type<number[]>().notNull().default([]),
  preAmpValue: doublePrecision('pre_amp_value').notNull().default(0),
  isEnabled: boolean('is_enabled').notNull().default(false),
  ...timestamps()
});

export const ignoredArtists = pgTable('ignored_artists', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  artistId: integer('artist_id')
    .notNull()
    .unique()
    .references(() => artists.id, {
      onDelete: 'cascade',
      onUpdate: 'cascade'
    }),
  ...timestamps()
});

export const ignoredFeaturingArtists = pgTable('ignored_featuring_artists', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  artistId: integer('artist_id')
    .notNull()
    .unique()
    .references(() => artists.id, {
      onDelete: 'cascade',
      onUpdate: 'cascade'
    }),
  ...timestamps()
});

export const ignoredDuplicateMetadata = pgTable(
  'ignored_duplicate_metadata',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    duplicateGroupId: varchar('duplicate_group_id', { length: 255 }).notNull(),
    songId: integer('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    ...timestamps()
  },
  (t) => [
    uniqueIndex('uq_ignored_duplicate_metadata_group_song').on(t.duplicateGroupId, t.songId),
    index('idx_ignored_duplicate_metadata_song').on(t.songId)
  ]
);

// ============================================================================
// Many-to-Many Junction Tables
// ============================================================================
export const artworksSongs = pgTable(
  'artworks_songs',
  {
    songId: integer('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    artworkId: integer('artwork_id')
      .notNull()
      .references(() => artworks.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    ...timestamps()
  },
  (table) => [
    primaryKey({ columns: [table.songId, table.artworkId] }),
    index('idx_artworks_songs_artwork_id').on(table.artworkId)
  ]
);

export const artistsArtworks = pgTable(
  'artists_artworks',
  {
    artistId: integer('artist_id')
      .notNull()
      .references(() => artists.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    artworkId: integer('artwork_id')
      .notNull()
      .references(() => artworks.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    ...timestamps()
  },
  (table) => [
    primaryKey({ columns: [table.artistId, table.artworkId] }),
    index('idx_artists_artworks_artwork_id').on(table.artworkId)
  ]
);

export const albumsArtworks = pgTable(
  'albums_artworks',
  {
    albumId: integer('album_id')
      .notNull()
      .references(() => albums.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    artworkId: integer('artwork_id')
      .notNull()
      .references(() => artworks.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    ...timestamps()
  },
  (table) => [
    primaryKey({ columns: [table.albumId, table.artworkId] }),
    index('idx_albums_artworks_artwork_id').on(table.artworkId)
  ]
);

export const artistsSongs = pgTable(
  'artists_songs',
  {
    songId: integer('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    artistId: integer('artist_id')
      .notNull()
      .references(() => artists.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    ...timestamps()
  },
  (table) => [
    primaryKey({ columns: [table.songId, table.artistId] }),
    index('idx_artists_songs_artist_id').on(table.artistId)
  ]
);

export const albumsSongs = pgTable(
  'albums_songs',
  {
    albumId: integer('album_id')
      .notNull()
      .references(() => albums.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    songId: integer('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    ...timestamps()
  },
  (table) => [
    primaryKey({ columns: [table.albumId, table.songId] }),
    index('idx_albums_songs_song_id').on(table.songId)
  ]
);

export const genresSongs = pgTable(
  'genres_songs',
  {
    genreId: integer('genre_id')
      .notNull()
      .references(() => genres.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    songId: integer('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    ...timestamps()
  },
  (table) => [
    primaryKey({ columns: [table.genreId, table.songId] }),
    index('idx_genres_songs_song_id').on(table.songId)
  ]
);

export const artworksGenres = pgTable(
  'artworks_genres',
  {
    genreId: integer('genre_id')
      .notNull()
      .references(() => genres.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    artworkId: integer('artwork_id')
      .notNull()
      .references(() => artworks.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    ...timestamps()
  },
  (table) => [
    primaryKey({ columns: [table.genreId, table.artworkId] }),
    index('idx_artworks_genres_artwork_id').on(table.artworkId)
  ]
);

export const playlistsSongs = pgTable(
  'playlists_songs',
  {
    playlistId: integer('playlist_id')
      .notNull()
      .references(() => playlists.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    songId: integer('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    position: integer('position').notNull().default(0),
    ...timestamps()
  },
  (table) => [
    primaryKey({ columns: [table.playlistId, table.songId] }),
    check('chk_playlists_songs_position_non_negative', sql`${table.position} >= 0`),
    index('idx_playlists_songs_song_id').on(table.songId),
    index('idx_playlists_songs_playlist_position').on(table.playlistId, table.position.asc())
  ]
);

export const artworksPlaylists = pgTable(
  'artworks_playlists',
  {
    playlistId: integer('playlist_id')
      .notNull()
      .references(() => playlists.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    artworkId: integer('artwork_id')
      .notNull()
      .references(() => artworks.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    ...timestamps()
  },
  (table) => [
    primaryKey({ columns: [table.playlistId, table.artworkId] }),
    index('idx_artworks_playlists_artwork_id').on(table.artworkId)
  ]
);

export const albumsArtists = pgTable(
  'albums_artists',
  {
    albumId: integer('album_id')
      .notNull()
      .references(() => albums.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    artistId: integer('artist_id')
      .notNull()
      .references(() => artists.id, {
        onDelete: 'cascade',
        onUpdate: 'cascade'
      }),
    ...timestamps()
  },
  (table) => [
    primaryKey({ columns: [table.albumId, table.artistId] }),
    index('idx_albums_artists_artist_id').on(table.artistId)
  ]
);

// ============================================================================
// AI Recommendation Tables
// ============================================================================

export const songAudioFeatures = pgTable(
  'song_audio_features',
  {
    songId: integer('song_id')
      .primaryKey()
      .references(() => songs.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    rmsEnergy: doublePrecision('rms_energy'),
    crestFactor: doublePrecision('crest_factor'),
    zeroCrossingRate: doublePrecision('zero_crossing_rate'),
    spectralCentroid: doublePrecision('spectral_centroid'),
    lowEnergyRatio: doublePrecision('low_energy_ratio'),
    midEnergyRatio: doublePrecision('mid_energy_ratio'),
    highEnergyRatio: doublePrecision('high_energy_ratio'),
    estimatedBpm: doublePrecision('estimated_bpm'),
    pulseClarity: doublePrecision('pulse_clarity'),
    featureVector: cube('feature_vector'),
    featureVersion: integer('feature_version').notNull().default(1),
    globalListeners: integer('global_listeners'),
    globalPlaycount: integer('global_playcount'),
    listenBrainzSyncedAt: timestamp('listenbrainz_synced_at', { withTimezone: true }),
    ...timestamps()
  },
  (t) => [
    index('idx_song_audio_features_vector').using('gist', t.featureVector),
    index('idx_song_audio_features_lb_synced')
      .on(t.listenBrainzSyncedAt)
      .where(sql`${t.listenBrainzSyncedAt} IS NULL`)
  ]
);

// ============================================================================
// ListenBrainz Integration Tables
// ============================================================================

export const listenBrainzQueue = pgTable(
  'listenbrainz_queue',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    operationType: listenbrainzOperationTypeEnum('operation_type').notNull(),
    status: listenbrainzQueueStatusEnum('status').notNull().default('pending'),
    songId: integer('song_id').references(() => songs.id, {
      onDelete: 'set null',
      onUpdate: 'cascade'
    }),
    listenedAt: integer('listened_at'),
    trackName: varchar('track_name', { length: 4096 }),
    artistName: text('artist_name'),
    releaseName: varchar('release_name', { length: 1024 }),
    recordingMbid: varchar('recording_mbid', { length: 64 }),
    artistMbids: jsonb('artist_mbids').$type<string[] | null>().default(null),
    releaseMbid: varchar('release_mbid', { length: 64 }),
    isrc: varchar('isrc', { length: 64 }),
    durationMs: integer('duration_ms'),
    trackNumber: integer('track_number'),
    discNumber: integer('disc_number'),
    retryCount: integer('retry_count').notNull().default(0),
    lastError: text('last_error'),
    ...timestamps()
  },
  (t) => [
    check('chk_listenbrainz_queue_retry_count_non_negative', sql`${t.retryCount} >= 0`),
    index('idx_listenbrainz_queue_status_created_at').on(t.status, t.createdAt)
  ]
);

export const listenBrainzTags = pgTable(
  'listenbrainz_tags',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    name: varchar('name', { length: 255 }).notNull(),
    nameCI: citext('name_ci').generatedAlwaysAs((): SQL => sql`${listenBrainzTags.name}::citext`),
    ...timestamps()
  },
  (t) => [uniqueIndex('uq_listenbrainz_tags_name_ci').on(t.nameCI)]
);

export const songsListenBrainzTags = pgTable(
  'songs_listenbrainz_tags',
  {
    songId: integer('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    tagId: integer('tag_id')
      .notNull()
      .references(() => listenBrainzTags.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    weight: integer('weight').notNull().default(1),
    ...timestamps()
  },
  (t) => [
    primaryKey({ columns: [t.songId, t.tagId] }),
    index('idx_songs_listenbrainz_tags_tag_id').on(t.tagId)
  ]
);

export const artistsListenBrainzTags = pgTable(
  'artists_listenbrainz_tags',
  {
    artistId: integer('artist_id')
      .notNull()
      .references(() => artists.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    tagId: integer('tag_id')
      .notNull()
      .references(() => listenBrainzTags.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    weight: integer('weight').notNull().default(1),
    ...timestamps()
  },
  (t) => [
    primaryKey({ columns: [t.artistId, t.tagId] }),
    index('idx_artists_listenbrainz_tags_tag_id').on(t.tagId)
  ]
);

export const albumsListenBrainzTags = pgTable(
  'albums_listenbrainz_tags',
  {
    albumId: integer('album_id')
      .notNull()
      .references(() => albums.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    tagId: integer('tag_id')
      .notNull()
      .references(() => listenBrainzTags.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    weight: integer('weight').notNull().default(1),
    ...timestamps()
  },
  (t) => [
    primaryKey({ columns: [t.albumId, t.tagId] }),
    index('idx_albums_listenbrainz_tags_tag_id').on(t.tagId)
  ]
);

export const songSimilarities = pgTable(
  'song_similarities',
  {
    songId: integer('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    similarSongId: integer('similar_song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    matchScore: doublePrecision('match_score').notNull(),
    ...timestamps()
  },
  (t) => [
    primaryKey({ columns: [t.songId, t.similarSongId] }),
    index('idx_song_similarities_song_score').on(t.songId, t.matchScore.desc())
  ]
);

export const artistSimilarities = pgTable(
  'artist_similarities',
  {
    artistId: integer('artist_id')
      .notNull()
      .references(() => artists.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    similarArtistId: integer('similar_artist_id')
      .notNull()
      .references(() => artists.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    matchScore: doublePrecision('match_score').notNull(),
    ...timestamps()
  },
  (t) => [
    primaryKey({ columns: [t.artistId, t.similarArtistId] }),
    index('idx_artist_similarities_artist_score').on(t.artistId, t.matchScore.desc())
  ]
);

// ============================================================================
// Playback & Queue Persistence Tables
// ============================================================================

export const playbackPreferences = pgTable(
  'playback_preferences',
  {
    id: integer('id').primaryKey().default(1),
    volume: integer('volume').notNull().default(50),
    isMuted: boolean('is_muted').notNull().default(false),
    repeatMode: repeatModeEnum('repeat_mode').notNull().default('false'),
    isShuffling: boolean('is_shuffling').notNull().default(false),
    playbackRate: doublePrecision('playback_rate').notNull().default(1.0),
    selectedAudioDevice: text('selected_audio_device').notNull().default(''),
    ...updatedAtColumn()
  },
  (t) => [
    check('chk_playback_preferences_singleton', sql`${t.id} = 1`),
    check('chk_playback_preferences_volume', sql`${t.volume} >= 0 AND ${t.volume} <= 100`),
    check('chk_playback_preferences_rate', sql`${t.playbackRate} > 0`)
  ]
);

export const playbackSession = pgTable(
  'playback_session',
  {
    id: integer('id').primaryKey().default(1),
    currentSongId: integer('current_song_id').references(() => songs.id, {
      onDelete: 'set null',
      onUpdate: 'cascade'
    }),
    stoppedPosition: doublePrecision('stopped_position').notNull().default(0),
    ...updatedAtColumn()
  },
  (t) => [
    check('chk_playback_session_singleton', sql`${t.id} = 1`),
    check('chk_playback_session_stopped_position', sql`${t.stoppedPosition} >= 0`)
  ]
);

export const playbackQueue = pgTable(
  'playback_queue',
  {
    id: integer('id').primaryKey().default(1),
    position: integer('position').notNull().default(0),
    songIds: jsonb('song_ids').$type<number[]>().notNull().default([]),
    queueBeforeShuffle: jsonb('queue_before_shuffle').$type<number[] | null>().default(null),
    metadata: jsonb('metadata').$type<PlayerQueueMetadata | null>().default(null),
    ...updatedAtColumn()
  },
  (t) => [
    check('chk_playback_queue_singleton', sql`${t.id} = 1`),
    check('chk_playback_queue_position', sql`${t.position} >= 0`)
  ]
);

export const unparsableSongs = pgTable(
  'unparsable_songs',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    path: text('path').notNull().unique(),
    errorMessage: text('error_message').notNull(),
    fileModifiedAt: timestamp('file_modified_at', { withTimezone: true }).notNull(),
    isDismissed: boolean('is_dismissed').notNull().default(false),
    ...timestamps()
  },
  (t) => [index('idx_unparsable_songs_is_dismissed').on(t.isDismissed)]
);

// ============================================================================
// Relations
// ============================================================================

export const relations = defineRelations(
  {
    artists,
    musicFolders,
    songs,
    artworks,
    palettes,
    paletteSwatches,
    albums,
    genres,
    playlists,
    playEvents,
    seekEvents,
    skipEvents,
    playHistory,
    userSettings,
    userKeyboardShortcuts,
    userEqualizerPreset,
    ignoredArtists,
    ignoredFeaturingArtists,
    ignoredDuplicateMetadata,
    artworksSongs,
    artistsArtworks,
    albumsArtworks,
    artistsSongs,
    albumsSongs,
    genresSongs,
    artworksGenres,
    playlistsSongs,
    artworksPlaylists,
    albumsArtists,
    songAudioFeatures,
    listenBrainzQueue,
    listenBrainzTags,
    songsListenBrainzTags,
    artistsListenBrainzTags,
    albumsListenBrainzTags,
    songSimilarities,
    artistSimilarities,
    playbackPreferences,
    playbackSession,
    playbackQueue,
    unparsableSongs
  },
  (r) => ({
    // User Preferences Relations
    ignoredArtists: {
      artist: r.one.artists({
        from: r.ignoredArtists.artistId,
        to: r.artists.id,
        optional: false
      })
    },

    ignoredFeaturingArtists: {
      artist: r.one.artists({
        from: r.ignoredFeaturingArtists.artistId,
        to: r.artists.id,
        optional: false
      })
    },

    ignoredDuplicateMetadata: {
      song: r.one.songs({
        from: r.ignoredDuplicateMetadata.songId,
        to: r.songs.id,
        optional: false
      })
    },

    // Main Table Relations
    albums: {
      songs: r.many.albumsSongs(),
      artists: r.many.albumsArtists(),
      artworks: r.many.albumsArtworks()
    },

    artists: {
      songs: r.many.artistsSongs(),
      albums: r.many.albumsArtists(),
      artworks: r.many.artistsArtworks()
    },

    musicFolders: {
      songs: r.many.songs()
    },

    songs: {
      folder: r.one.musicFolders({
        from: r.songs.folderId,
        to: r.musicFolders.id
      }),
      audioFeatures: r.one.songAudioFeatures({
        from: r.songs.id,
        to: r.songAudioFeatures.songId
      }),
      artists: r.many.artistsSongs(),
      albums: r.many.albumsSongs(),
      genres: r.many.genresSongs(),
      artworks: r.many.artworksSongs(),
      playlists: r.many.playlistsSongs(),
      playHistory: r.many.playHistory(),
      playEvents: r.many.playEvents(),
      seekEvents: r.many.seekEvents(),
      skipEvents: r.many.skipEvents()
    },

    artworks: {
      songs: r.many.artworksSongs(),
      artists: r.many.artistsArtworks(),
      albums: r.many.albumsArtworks(),
      genres: r.many.artworksGenres(),
      playlists: r.many.artworksPlaylists(),
      palette: r.one.palettes({
        from: r.artworks.id,
        to: r.palettes.artworkId
      })
    },

    palettes: {
      artwork: r.one.artworks({
        from: r.palettes.artworkId,
        to: r.artworks.id,
        optional: false
      }),
      swatches: r.many.paletteSwatches()
    },

    paletteSwatches: {
      palette: r.one.palettes({
        from: r.paletteSwatches.paletteId,
        to: r.palettes.id,
        optional: false
      })
    },

    genres: {
      songs: r.many.genresSongs(),
      artworks: r.many.artworksGenres()
    },

    playlists: {
      songs: r.many.playlistsSongs(),
      artworks: r.many.artworksPlaylists()
    },

    playEvents: {
      song: r.one.songs({
        from: r.playEvents.songId,
        to: r.songs.id,
        optional: false
      })
    },

    seekEvents: {
      song: r.one.songs({
        from: r.seekEvents.songId,
        to: r.songs.id,
        optional: false
      })
    },

    skipEvents: {
      song: r.one.songs({
        from: r.skipEvents.songId,
        to: r.songs.id,
        optional: false
      })
    },

    playHistory: {
      song: r.one.songs({
        from: r.playHistory.songId,
        to: r.songs.id,
        optional: false
      })
    },

    playbackSession: {
      currentSong: r.one.songs({
        from: r.playbackSession.currentSongId,
        to: r.songs.id
      })
    },

    // Junction Table Relations
    artistsSongs: {
      artist: r.one.artists({
        from: r.artistsSongs.artistId,
        to: r.artists.id,
        optional: false
      }),
      song: r.one.songs({
        from: r.artistsSongs.songId,
        to: r.songs.id,
        optional: false
      })
    },

    albumsSongs: {
      album: r.one.albums({
        from: r.albumsSongs.albumId,
        to: r.albums.id,
        optional: false
      }),
      song: r.one.songs({
        from: r.albumsSongs.songId,
        to: r.songs.id,
        optional: false
      })
    },

    albumsArtists: {
      album: r.one.albums({
        from: r.albumsArtists.albumId,
        to: r.albums.id,
        optional: false
      }),
      artist: r.one.artists({
        from: r.albumsArtists.artistId,
        to: r.artists.id,
        optional: false
      })
    },

    artworksSongs: {
      artwork: r.one.artworks({
        from: r.artworksSongs.artworkId,
        to: r.artworks.id,
        optional: false
      }),
      song: r.one.songs({
        from: r.artworksSongs.songId,
        to: r.songs.id,
        optional: false
      })
    },

    artistsArtworks: {
      artist: r.one.artists({
        from: r.artistsArtworks.artistId,
        to: r.artists.id,
        optional: false
      }),
      artwork: r.one.artworks({
        from: r.artistsArtworks.artworkId,
        to: r.artworks.id,
        optional: false
      })
    },

    albumsArtworks: {
      album: r.one.albums({
        from: r.albumsArtworks.albumId,
        to: r.albums.id,
        optional: false
      }),
      artwork: r.one.artworks({
        from: r.albumsArtworks.artworkId,
        to: r.artworks.id,
        optional: false
      })
    },

    genresSongs: {
      genre: r.one.genres({
        from: r.genresSongs.genreId,
        to: r.genres.id,
        optional: false
      }),
      song: r.one.songs({
        from: r.genresSongs.songId,
        to: r.songs.id,
        optional: false
      })
    },

    artworksGenres: {
      artwork: r.one.artworks({
        from: r.artworksGenres.artworkId,
        to: r.artworks.id,
        optional: false
      }),
      genre: r.one.genres({
        from: r.artworksGenres.genreId,
        to: r.genres.id,
        optional: false
      })
    },

    playlistsSongs: {
      playlist: r.one.playlists({
        from: r.playlistsSongs.playlistId,
        to: r.playlists.id,
        optional: false
      }),
      song: r.one.songs({
        from: r.playlistsSongs.songId,
        to: r.songs.id,
        optional: false
      })
    },

    artworksPlaylists: {
      artwork: r.one.artworks({
        from: r.artworksPlaylists.artworkId,
        to: r.artworks.id,
        optional: false
      }),
      playlist: r.one.playlists({
        from: r.artworksPlaylists.playlistId,
        to: r.playlists.id,
        optional: false
      })
    },

    songAudioFeatures: {
      song: r.one.songs({
        from: r.songAudioFeatures.songId,
        to: r.songs.id,
        optional: false
      })
    },

    listenBrainzQueue: {
      song: r.one.songs({
        from: r.listenBrainzQueue.songId,
        to: r.songs.id
      })
    },

    listenBrainzTags: {
      songs: r.many.songsListenBrainzTags(),
      artists: r.many.artistsListenBrainzTags(),
      albums: r.many.albumsListenBrainzTags()
    },

    songsListenBrainzTags: {
      song: r.one.songs({
        from: r.songsListenBrainzTags.songId,
        to: r.songs.id,
        optional: false
      }),
      tag: r.one.listenBrainzTags({
        from: r.songsListenBrainzTags.tagId,
        to: r.listenBrainzTags.id,
        optional: false
      })
    },

    artistsListenBrainzTags: {
      artist: r.one.artists({
        from: r.artistsListenBrainzTags.artistId,
        to: r.artists.id,
        optional: false
      }),
      tag: r.one.listenBrainzTags({
        from: r.artistsListenBrainzTags.tagId,
        to: r.listenBrainzTags.id,
        optional: false
      })
    },

    albumsListenBrainzTags: {
      album: r.one.albums({
        from: r.albumsListenBrainzTags.albumId,
        to: r.albums.id,
        optional: false
      }),
      tag: r.one.listenBrainzTags({
        from: r.albumsListenBrainzTags.tagId,
        to: r.listenBrainzTags.id,
        optional: false
      })
    },

    songSimilarities: {
      song: r.one.songs({
        from: r.songSimilarities.songId,
        to: r.songs.id,
        optional: false
      }),
      similarSong: r.one.songs({
        from: r.songSimilarities.similarSongId,
        to: r.songs.id,
        optional: false
      })
    },

    artistSimilarities: {
      artist: r.one.artists({
        from: r.artistSimilarities.artistId,
        to: r.artists.id,
        optional: false
      }),
      similarArtist: r.one.artists({
        from: r.artistSimilarities.similarArtistId,
        to: r.artists.id,
        optional: false
      })
    }
  })
);
