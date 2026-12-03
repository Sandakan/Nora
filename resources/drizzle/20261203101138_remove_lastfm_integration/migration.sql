ALTER TABLE "albums_lastfm_tags" DROP CONSTRAINT "albums_lastfm_tags_tag_id_lastfm_tags_id_fkey";--> statement-breakpoint
ALTER TABLE "artists_lastfm_tags" DROP CONSTRAINT "artists_lastfm_tags_tag_id_lastfm_tags_id_fkey";--> statement-breakpoint
ALTER TABLE "songs_lastfm_tags" DROP CONSTRAINT "songs_lastfm_tags_tag_id_lastfm_tags_id_fkey";--> statement-breakpoint
DROP TABLE "albums_lastfm_tags";--> statement-breakpoint
DROP TABLE "artist_similarities";--> statement-breakpoint
DROP TABLE "artists_lastfm_tags";--> statement-breakpoint
DROP TABLE "lastfm_tags";--> statement-breakpoint
DROP TABLE "scrobble_queue";--> statement-breakpoint
DROP TABLE "song_similarities";--> statement-breakpoint
DROP TABLE "songs_lastfm_tags";--> statement-breakpoint
DROP INDEX "idx_song_audio_features_lastfm_synced";--> statement-breakpoint
ALTER TABLE "song_audio_features" DROP COLUMN "global_listeners";--> statement-breakpoint
ALTER TABLE "song_audio_features" DROP COLUMN "global_playcount";--> statement-breakpoint
ALTER TABLE "song_audio_features" DROP COLUMN "lastfm_synced_at";--> statement-breakpoint
ALTER TABLE "user_settings" DROP COLUMN "send_song_scrobbling_data_to_lastfm";--> statement-breakpoint
ALTER TABLE "user_settings" DROP COLUMN "send_song_favorites_data_to_lastfm";--> statement-breakpoint
ALTER TABLE "user_settings" DROP COLUMN "send_now_playing_song_data_to_lastfm";--> statement-breakpoint
ALTER TABLE "user_settings" DROP COLUMN "lastfm_session_name";--> statement-breakpoint
ALTER TABLE "user_settings" DROP COLUMN "lastfm_session_key";--> statement-breakpoint
DROP TYPE "scrobble_operation_type";--> statement-breakpoint
DROP TYPE "scrobble_status";