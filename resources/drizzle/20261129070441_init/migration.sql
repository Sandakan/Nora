CREATE TYPE "artwork_source" AS ENUM('LOCAL', 'REMOTE');--> statement-breakpoint
CREATE TYPE "repeat_mode" AS ENUM('false', 'repeat', 'repeat-1');--> statement-breakpoint
CREATE TYPE "scrobble_operation_type" AS ENUM('scrobble', 'track.love', 'track.unlove');--> statement-breakpoint
CREATE TYPE "scrobble_status" AS ENUM('pending', 'sending', 'failed');--> statement-breakpoint
CREATE TYPE "swatch_type" AS ENUM('VIBRANT', 'LIGHT_VIBRANT', 'DARK_VIBRANT', 'MUTED', 'LIGHT_MUTED', 'DARK_MUTED');--> statement-breakpoint
CREATE TYPE "window_state" AS ENUM('normal', 'maximized', 'minimized');--> statement-breakpoint
CREATE TABLE "albums" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "albums_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"title" varchar(255) NOT NULL,
	"title_ci" citext GENERATED ALWAYS AS ("albums"."title"::citext) STORED,
	"mbid" varchar(64),
	"year" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "albums_artists" (
	"album_id" integer,
	"artist_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "albums_artists_pkey" PRIMARY KEY("album_id","artist_id")
);
--> statement-breakpoint
CREATE TABLE "albums_artworks" (
	"album_id" integer,
	"artwork_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "albums_artworks_pkey" PRIMARY KEY("album_id","artwork_id")
);
--> statement-breakpoint
CREATE TABLE "albums_lastfm_tags" (
	"album_id" integer,
	"tag_id" integer,
	"weight" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "albums_lastfm_tags_pkey" PRIMARY KEY("album_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "albums_songs" (
	"album_id" integer,
	"song_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "albums_songs_pkey" PRIMARY KEY("album_id","song_id")
);
--> statement-breakpoint
CREATE TABLE "artist_similarities" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "artist_similarities_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"source_artist_id" integer NOT NULL,
	"target_artist_id" integer,
	"target_artist_name" varchar(1024) NOT NULL,
	"target_artist_name_ci" citext GENERATED ALWAYS AS ("artist_similarities"."target_artist_name"::citext) STORED,
	"target_mbid" varchar(64),
	"target_url" text,
	"match_score" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_artist_similarities_match_score" CHECK ("match_score" >= 0 AND "match_score" <= 1)
);
--> statement-breakpoint
CREATE TABLE "artists" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "artists_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" varchar(1024) NOT NULL,
	"name_ci" citext GENERATED ALWAYS AS ("artists"."name"::citext) STORED,
	"mbid" varchar(64),
	"is_favorite" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "artists_artworks" (
	"artist_id" integer,
	"artwork_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artists_artworks_pkey" PRIMARY KEY("artist_id","artwork_id")
);
--> statement-breakpoint
CREATE TABLE "artists_lastfm_tags" (
	"artist_id" integer,
	"tag_id" integer,
	"weight" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "artists_lastfm_tags_pkey" PRIMARY KEY("artist_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "artists_songs" (
	"song_id" integer,
	"artist_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artists_songs_pkey" PRIMARY KEY("song_id","artist_id")
);
--> statement-breakpoint
CREATE TABLE "artworks" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "artworks_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"path" text NOT NULL,
	"source" "artwork_source" DEFAULT 'LOCAL'::"artwork_source" NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_artworks_dimensions_non_negative" CHECK ("width" >= 0 AND "height" >= 0)
);
--> statement-breakpoint
CREATE TABLE "artworks_genres" (
	"genre_id" integer,
	"artwork_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artworks_genres_pkey" PRIMARY KEY("genre_id","artwork_id")
);
--> statement-breakpoint
CREATE TABLE "artworks_playlists" (
	"playlist_id" integer,
	"artwork_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artworks_playlists_pkey" PRIMARY KEY("playlist_id","artwork_id")
);
--> statement-breakpoint
CREATE TABLE "artworks_songs" (
	"song_id" integer,
	"artwork_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artworks_songs_pkey" PRIMARY KEY("song_id","artwork_id")
);
--> statement-breakpoint
CREATE TABLE "genres" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "genres_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" varchar(255) NOT NULL,
	"name_ci" citext GENERATED ALWAYS AS ("genres"."name"::citext) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "genres_songs" (
	"genre_id" integer,
	"song_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "genres_songs_pkey" PRIMARY KEY("genre_id","song_id")
);
--> statement-breakpoint
CREATE TABLE "ignored_artists" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ignored_artists_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"artist_id" integer NOT NULL UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ignored_duplicate_metadata" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ignored_duplicate_metadata_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"duplicate_group_id" varchar(255) NOT NULL,
	"song_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ignored_featuring_artists" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ignored_featuring_artists_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"artist_id" integer NOT NULL UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lastfm_tags" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "lastfm_tags_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" varchar(255) NOT NULL,
	"name_ci" citext GENERATED ALWAYS AS ("lastfm_tags"."name"::citext) STORED,
	"url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "music_folders" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "music_folders_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"path" text NOT NULL UNIQUE,
	"name" varchar(512) NOT NULL,
	"is_root" boolean DEFAULT false NOT NULL,
	"is_blacklisted" boolean DEFAULT false NOT NULL,
	"is_blacklisted_updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "palette_swatches" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "palette_swatches_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"population" integer NOT NULL,
	"hex" varchar(9) NOT NULL,
	"hsl" jsonb NOT NULL,
	"swatch_type" "swatch_type" DEFAULT 'VIBRANT'::"swatch_type" NOT NULL,
	"palette_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_palette_swatches_population_non_negative" CHECK ("population" >= 0)
);
--> statement-breakpoint
CREATE TABLE "palettes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "palettes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"artwork_id" integer NOT NULL UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "play_events" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "play_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"playback_percentage" double precision NOT NULL,
	"chosen_by_user" boolean DEFAULT false NOT NULL,
	"song_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_play_events_percentage_non_negative" CHECK ("playback_percentage" >= 0)
);
--> statement-breakpoint
CREATE TABLE "play_history" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "play_history_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"song_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "playback_preferences" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"volume" integer DEFAULT 50 NOT NULL,
	"is_muted" boolean DEFAULT false NOT NULL,
	"repeat_mode" "repeat_mode" DEFAULT 'false'::"repeat_mode" NOT NULL,
	"is_shuffling" boolean DEFAULT false NOT NULL,
	"playback_rate" double precision DEFAULT 1 NOT NULL,
	"selected_audio_device" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_playback_preferences_singleton" CHECK ("id" = 1),
	CONSTRAINT "chk_playback_preferences_volume" CHECK ("volume" >= 0 AND "volume" <= 100),
	CONSTRAINT "chk_playback_preferences_rate" CHECK ("playback_rate" > 0)
);
--> statement-breakpoint
CREATE TABLE "playback_queue" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"position" integer DEFAULT 0 NOT NULL,
	"song_ids" jsonb DEFAULT '[]' NOT NULL,
	"queue_before_shuffle" jsonb DEFAULT 'null',
	"metadata" jsonb DEFAULT 'null',
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_playback_queue_singleton" CHECK ("id" = 1),
	CONSTRAINT "chk_playback_queue_position" CHECK ("position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "playback_session" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"current_song_id" integer,
	"stopped_position" double precision DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_playback_session_singleton" CHECK ("id" = 1),
	CONSTRAINT "chk_playback_session_stopped_position" CHECK ("stopped_position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "playlists" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "playlists_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" varchar(255) NOT NULL,
	"name_ci" citext GENERATED ALWAYS AS ("playlists"."name"::citext) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "playlists_songs" (
	"playlist_id" integer,
	"song_id" integer,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "playlists_songs_pkey" PRIMARY KEY("playlist_id","song_id"),
	CONSTRAINT "chk_playlists_songs_position_non_negative" CHECK ("position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "scrobble_queue" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "scrobble_queue_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"song_id" integer,
	"start_time_secs" integer,
	"operation_type" "scrobble_operation_type" NOT NULL,
	"track_title" varchar(4096),
	"artist_names" text,
	"status" "scrobble_status" DEFAULT 'pending'::"scrobble_status" NOT NULL,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_scrobble_queue_retry_count_non_negative" CHECK ("retry_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "seek_events" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "seek_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"position" double precision NOT NULL,
	"song_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_seek_events_position_non_negative" CHECK ("position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "skip_events" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "skip_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"position" double precision NOT NULL,
	"song_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_skip_events_position_non_negative" CHECK ("position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "song_audio_features" (
	"song_id" integer PRIMARY KEY,
	"rms_energy" double precision,
	"crest_factor" double precision,
	"zero_crossing_rate" double precision,
	"spectral_centroid" double precision,
	"low_energy_ratio" double precision,
	"mid_energy_ratio" double precision,
	"high_energy_ratio" double precision,
	"estimated_bpm" double precision,
	"pulse_clarity" double precision,
	"feature_vector" cube,
	"global_listeners" integer,
	"global_playcount" integer,
	"lastfm_synced_at" timestamp with time zone,
	"feature_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "song_similarities" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "song_similarities_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"source_song_id" integer NOT NULL,
	"target_song_id" integer,
	"target_title" varchar(4096) NOT NULL,
	"target_title_ci" citext GENERATED ALWAYS AS ("song_similarities"."target_title"::citext) STORED,
	"target_artist" varchar(1024) NOT NULL,
	"target_artist_ci" citext GENERATED ALWAYS AS ("song_similarities"."target_artist"::citext) STORED,
	"target_mbid" varchar(64),
	"target_url" text,
	"match_score" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_song_similarities_match_score" CHECK ("match_score" >= 0 AND "match_score" <= 1)
);
--> statement-breakpoint
CREATE TABLE "songs" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "songs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"title" varchar(4096) NOT NULL,
	"title_ci" citext GENERATED ALWAYS AS ("songs"."title"::citext) STORED,
	"duration" double precision NOT NULL,
	"skip_count" integer DEFAULT 0 NOT NULL,
	"path" text NOT NULL UNIQUE,
	"is_favorite" boolean DEFAULT false NOT NULL,
	"sample_rate" integer,
	"bit_rate" integer,
	"no_of_channels" integer,
	"year" integer,
	"disk_number" integer,
	"track_number" integer,
	"mbid" varchar(64),
	"bpm" integer,
	"initial_key" varchar(32),
	"replay_gain_track_gain" double precision,
	"replay_gain_track_peak" double precision,
	"grouping" varchar(512),
	"publisher" varchar(512),
	"is_compilation" boolean DEFAULT false NOT NULL,
	"bits_per_sample" integer,
	"isrc" varchar(64),
	"folder_id" integer,
	"is_blacklisted" boolean DEFAULT false NOT NULL,
	"is_blacklisted_updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_favorite_updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"file_created_at" timestamp with time zone NOT NULL,
	"file_modified_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_songs_duration_non_negative" CHECK ("duration" >= 0),
	CONSTRAINT "chk_songs_skip_count_non_negative" CHECK ("skip_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "songs_lastfm_tags" (
	"song_id" integer,
	"tag_id" integer,
	"weight" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "songs_lastfm_tags_pkey" PRIMARY KEY("song_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "user_equalizer_preset" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "user_equalizer_preset_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"preset_name" varchar(255) DEFAULT 'Default' NOT NULL,
	"frequency_bands" jsonb DEFAULT '[]' NOT NULL,
	"is_enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_keyboard_shortcuts" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"shortcuts" jsonb DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_user_keyboard_shortcuts_singleton" CHECK ("id" = 1)
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"language" varchar(10) DEFAULT 'en' NOT NULL,
	"is_dark_mode" boolean DEFAULT true NOT NULL,
	"use_system_theme" boolean DEFAULT true NOT NULL,
	"auto_launch_app" boolean DEFAULT false NOT NULL,
	"open_window_maximized_on_start" boolean DEFAULT false NOT NULL,
	"open_window_as_hidden_on_system_start" boolean DEFAULT false NOT NULL,
	"is_mini_player_always_on_top" boolean DEFAULT false NOT NULL,
	"is_musixmatch_lyrics_enabled" boolean DEFAULT true NOT NULL,
	"hide_window_on_close" boolean DEFAULT false NOT NULL,
	"tray_single_click_toggles_window" boolean DEFAULT false NOT NULL,
	"send_song_scrobbling_data_to_lastfm" boolean DEFAULT false NOT NULL,
	"send_song_favorites_data_to_lastfm" boolean DEFAULT false NOT NULL,
	"send_now_playing_song_data_to_lastfm" boolean DEFAULT false NOT NULL,
	"save_lyrics_in_lrc_files_for_supported_songs" boolean DEFAULT true NOT NULL,
	"enable_discord_rpc" boolean DEFAULT true NOT NULL,
	"save_verbose_logs" boolean DEFAULT false NOT NULL,
	"enable_smart_auto_play" boolean DEFAULT false NOT NULL,
	"main_window_x" integer,
	"main_window_y" integer,
	"mini_player_x" integer,
	"mini_player_y" integer,
	"main_window_width" integer,
	"main_window_height" integer,
	"mini_player_width" integer,
	"mini_player_height" integer,
	"zoom_factor" double precision DEFAULT 0.8 NOT NULL,
	"window_state" "window_state" DEFAULT 'normal'::"window_state" NOT NULL,
	"recent_searches" jsonb DEFAULT '[]' NOT NULL,
	"custom_lrc_files_save_location" text,
	"lastfm_session_name" varchar(255),
	"lastfm_session_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_user_settings_singleton" CHECK ("id" = 1),
	CONSTRAINT "chk_user_settings_zoom_factor_positive" CHECK ("zoom_factor" > 0)
);
--> statement-breakpoint
CREATE INDEX "idx_albums_title" ON "albums" ("title");--> statement-breakpoint
CREATE INDEX "idx_albums_title_ci" ON "albums" ("title_ci");--> statement-breakpoint
CREATE INDEX "idx_albums_title_ci_trgm" ON "albums" USING gin ("title_ci" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "idx_albums_year" ON "albums" ("year" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_albums_mbid" ON "albums" ("mbid") WHERE "mbid" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_albums_artists_artist_id" ON "albums_artists" ("artist_id");--> statement-breakpoint
CREATE INDEX "idx_albums_artworks_artwork_id" ON "albums_artworks" ("artwork_id");--> statement-breakpoint
CREATE INDEX "idx_albums_lastfm_tags_tag_id" ON "albums_lastfm_tags" ("tag_id");--> statement-breakpoint
CREATE INDEX "idx_albums_songs_song_id" ON "albums_songs" ("song_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_artist_similarities_source_target" ON "artist_similarities" ("source_artist_id","target_artist_name_ci");--> statement-breakpoint
CREATE INDEX "idx_artist_similarities_target" ON "artist_similarities" ("target_artist_id") WHERE "target_artist_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_artist_similarities_target_mbid" ON "artist_similarities" ("target_mbid") WHERE "target_mbid" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_artist_similarities_target_name_ci" ON "artist_similarities" ("target_artist_name_ci");--> statement-breakpoint
CREATE INDEX "idx_artist_similarities_match_score" ON "artist_similarities" ("match_score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_artists_name" ON "artists" ("name");--> statement-breakpoint
CREATE INDEX "idx_artists_name_ci" ON "artists" ("name_ci");--> statement-breakpoint
CREATE INDEX "idx_artists_name_ci_trgm" ON "artists" USING gin ("name_ci" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "idx_artists_is_favorite" ON "artists" ("is_favorite") WHERE "is_favorite" = true;--> statement-breakpoint
CREATE INDEX "idx_artists_mbid" ON "artists" ("mbid") WHERE "mbid" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_artists_artworks_artwork_id" ON "artists_artworks" ("artwork_id");--> statement-breakpoint
CREATE INDEX "idx_artists_lastfm_tags_tag_id" ON "artists_lastfm_tags" ("tag_id");--> statement-breakpoint
CREATE INDEX "idx_artists_songs_artist_id" ON "artists_songs" ("artist_id");--> statement-breakpoint
CREATE INDEX "idx_artworks_path" ON "artworks" ("path");--> statement-breakpoint
CREATE INDEX "idx_artworks_source_dimensions" ON "artworks" ("source","width","height");--> statement-breakpoint
CREATE INDEX "idx_artworks_genres_artwork_id" ON "artworks_genres" ("artwork_id");--> statement-breakpoint
CREATE INDEX "idx_artworks_playlists_artwork_id" ON "artworks_playlists" ("artwork_id");--> statement-breakpoint
CREATE INDEX "idx_artworks_songs_artwork_id" ON "artworks_songs" ("artwork_id");--> statement-breakpoint
CREATE INDEX "idx_genres_name" ON "genres" ("name");--> statement-breakpoint
CREATE INDEX "idx_genres_name_ci" ON "genres" ("name_ci");--> statement-breakpoint
CREATE INDEX "idx_genres_name_ci_trgm" ON "genres" USING gin ("name_ci" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "idx_genres_songs_song_id" ON "genres_songs" ("song_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_ignored_duplicate_metadata_group_song" ON "ignored_duplicate_metadata" ("duplicate_group_id","song_id");--> statement-breakpoint
CREATE INDEX "idx_ignored_duplicate_metadata_song" ON "ignored_duplicate_metadata" ("song_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_lastfm_tags_name_ci" ON "lastfm_tags" ("name_ci");--> statement-breakpoint
CREATE INDEX "idx_music_folders_is_root" ON "music_folders" ("is_root") WHERE "is_root" = true;--> statement-breakpoint
CREATE INDEX "idx_music_folders_is_blacklisted" ON "music_folders" ("is_blacklisted") WHERE "is_blacklisted" = true;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_palette_swatches_palette_type" ON "palette_swatches" ("palette_id","swatch_type");--> statement-breakpoint
CREATE INDEX "idx_play_events_created_at" ON "play_events" ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_play_events_song_created" ON "play_events" ("song_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_play_history_song_id" ON "play_history" ("song_id");--> statement-breakpoint
CREATE INDEX "idx_play_history_created_at" ON "play_history" ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_playlists_name" ON "playlists" ("name");--> statement-breakpoint
CREATE INDEX "idx_playlists_name_ci" ON "playlists" ("name_ci");--> statement-breakpoint
CREATE INDEX "idx_playlists_name_ci_trgm" ON "playlists" USING gin ("name_ci" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "idx_playlists_created_at" ON "playlists" ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_playlists_songs_song_id" ON "playlists_songs" ("song_id");--> statement-breakpoint
CREATE INDEX "idx_playlists_songs_playlist_position" ON "playlists_songs" ("playlist_id","position");--> statement-breakpoint
CREATE INDEX "idx_scrobble_queue_status_created_at" ON "scrobble_queue" ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_seek_events_created_at" ON "seek_events" ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_seek_events_song_created" ON "seek_events" ("song_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_skip_events_created_at" ON "skip_events" ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_skip_events_song_created" ON "skip_events" ("song_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_song_audio_features_lastfm_synced" ON "song_audio_features" ("lastfm_synced_at");--> statement-breakpoint
CREATE INDEX "idx_song_audio_features_vector" ON "song_audio_features" USING gist ("feature_vector");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_song_similarities_source_target" ON "song_similarities" ("source_song_id","target_title_ci","target_artist_ci");--> statement-breakpoint
CREATE INDEX "idx_song_similarities_target" ON "song_similarities" ("target_song_id") WHERE "target_song_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_song_similarities_target_mbid" ON "song_similarities" ("target_mbid") WHERE "target_mbid" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_song_similarities_target_title_ci" ON "song_similarities" ("target_title_ci");--> statement-breakpoint
CREATE INDEX "idx_song_similarities_match_score" ON "song_similarities" ("match_score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_songs_title" ON "songs" ("title");--> statement-breakpoint
CREATE INDEX "idx_songs_title_ci" ON "songs" ("title_ci");--> statement-breakpoint
CREATE INDEX "idx_songs_title_ci_trgm" ON "songs" USING gin ("title_ci" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "idx_songs_folder_id" ON "songs" ("folder_id");--> statement-breakpoint
CREATE INDEX "idx_songs_created_at" ON "songs" ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_songs_favorite_updated_at" ON "songs" ("is_favorite_updated_at" DESC NULLS LAST) WHERE "is_favorite" = true;--> statement-breakpoint
CREATE INDEX "idx_songs_is_blacklisted" ON "songs" ("is_blacklisted") WHERE "is_blacklisted" = true;--> statement-breakpoint
CREATE INDEX "idx_songs_mbid" ON "songs" ("mbid") WHERE "mbid" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_songs_lastfm_tags_tag_id" ON "songs_lastfm_tags" ("tag_id");--> statement-breakpoint
ALTER TABLE "albums_artists" ADD CONSTRAINT "albums_artists_album_id_albums_id_fkey" FOREIGN KEY ("album_id") REFERENCES "albums"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "albums_artists" ADD CONSTRAINT "albums_artists_artist_id_artists_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artists"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "albums_artworks" ADD CONSTRAINT "albums_artworks_album_id_albums_id_fkey" FOREIGN KEY ("album_id") REFERENCES "albums"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "albums_artworks" ADD CONSTRAINT "albums_artworks_artwork_id_artworks_id_fkey" FOREIGN KEY ("artwork_id") REFERENCES "artworks"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "albums_lastfm_tags" ADD CONSTRAINT "albums_lastfm_tags_album_id_albums_id_fkey" FOREIGN KEY ("album_id") REFERENCES "albums"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "albums_lastfm_tags" ADD CONSTRAINT "albums_lastfm_tags_tag_id_lastfm_tags_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "lastfm_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "albums_songs" ADD CONSTRAINT "albums_songs_album_id_albums_id_fkey" FOREIGN KEY ("album_id") REFERENCES "albums"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "albums_songs" ADD CONSTRAINT "albums_songs_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artist_similarities" ADD CONSTRAINT "artist_similarities_source_artist_id_artists_id_fkey" FOREIGN KEY ("source_artist_id") REFERENCES "artists"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artist_similarities" ADD CONSTRAINT "artist_similarities_target_artist_id_artists_id_fkey" FOREIGN KEY ("target_artist_id") REFERENCES "artists"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artists_artworks" ADD CONSTRAINT "artists_artworks_artist_id_artists_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artists"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artists_artworks" ADD CONSTRAINT "artists_artworks_artwork_id_artworks_id_fkey" FOREIGN KEY ("artwork_id") REFERENCES "artworks"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artists_lastfm_tags" ADD CONSTRAINT "artists_lastfm_tags_artist_id_artists_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artists"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artists_lastfm_tags" ADD CONSTRAINT "artists_lastfm_tags_tag_id_lastfm_tags_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "lastfm_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artists_songs" ADD CONSTRAINT "artists_songs_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artists_songs" ADD CONSTRAINT "artists_songs_artist_id_artists_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artists"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artworks_genres" ADD CONSTRAINT "artworks_genres_genre_id_genres_id_fkey" FOREIGN KEY ("genre_id") REFERENCES "genres"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artworks_genres" ADD CONSTRAINT "artworks_genres_artwork_id_artworks_id_fkey" FOREIGN KEY ("artwork_id") REFERENCES "artworks"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artworks_playlists" ADD CONSTRAINT "artworks_playlists_playlist_id_playlists_id_fkey" FOREIGN KEY ("playlist_id") REFERENCES "playlists"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artworks_playlists" ADD CONSTRAINT "artworks_playlists_artwork_id_artworks_id_fkey" FOREIGN KEY ("artwork_id") REFERENCES "artworks"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artworks_songs" ADD CONSTRAINT "artworks_songs_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artworks_songs" ADD CONSTRAINT "artworks_songs_artwork_id_artworks_id_fkey" FOREIGN KEY ("artwork_id") REFERENCES "artworks"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "genres_songs" ADD CONSTRAINT "genres_songs_genre_id_genres_id_fkey" FOREIGN KEY ("genre_id") REFERENCES "genres"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "genres_songs" ADD CONSTRAINT "genres_songs_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ignored_artists" ADD CONSTRAINT "ignored_artists_artist_id_artists_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artists"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ignored_duplicate_metadata" ADD CONSTRAINT "ignored_duplicate_metadata_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ignored_featuring_artists" ADD CONSTRAINT "ignored_featuring_artists_artist_id_artists_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artists"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "palette_swatches" ADD CONSTRAINT "palette_swatches_palette_id_palettes_id_fkey" FOREIGN KEY ("palette_id") REFERENCES "palettes"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "palettes" ADD CONSTRAINT "palettes_artwork_id_artworks_id_fkey" FOREIGN KEY ("artwork_id") REFERENCES "artworks"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "play_events" ADD CONSTRAINT "play_events_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "play_history" ADD CONSTRAINT "play_history_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "playback_session" ADD CONSTRAINT "playback_session_current_song_id_songs_id_fkey" FOREIGN KEY ("current_song_id") REFERENCES "songs"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "playlists_songs" ADD CONSTRAINT "playlists_songs_playlist_id_playlists_id_fkey" FOREIGN KEY ("playlist_id") REFERENCES "playlists"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "playlists_songs" ADD CONSTRAINT "playlists_songs_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "scrobble_queue" ADD CONSTRAINT "scrobble_queue_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "seek_events" ADD CONSTRAINT "seek_events_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "skip_events" ADD CONSTRAINT "skip_events_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "song_audio_features" ADD CONSTRAINT "song_audio_features_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "song_similarities" ADD CONSTRAINT "song_similarities_source_song_id_songs_id_fkey" FOREIGN KEY ("source_song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "song_similarities" ADD CONSTRAINT "song_similarities_target_song_id_songs_id_fkey" FOREIGN KEY ("target_song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "songs" ADD CONSTRAINT "songs_folder_id_music_folders_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "music_folders"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "songs_lastfm_tags" ADD CONSTRAINT "songs_lastfm_tags_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "songs_lastfm_tags" ADD CONSTRAINT "songs_lastfm_tags_tag_id_lastfm_tags_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "lastfm_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;