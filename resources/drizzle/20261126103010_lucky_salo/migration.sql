CREATE TYPE "repeat_mode" AS ENUM('false', 'repeat', 'repeat-1');--> statement-breakpoint
CREATE TABLE "playback_preferences" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "playback_preferences_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"volume" integer DEFAULT 50 NOT NULL,
	"is_muted" boolean DEFAULT false NOT NULL,
	"repeat_mode" "repeat_mode" DEFAULT 'false'::"repeat_mode" NOT NULL,
	"is_shuffling" boolean DEFAULT false NOT NULL,
	"playback_rate" double precision DEFAULT 1 NOT NULL,
	"selected_audio_device" text DEFAULT '' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "playback_queue" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "playback_queue_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"position" integer DEFAULT 0 NOT NULL,
	"song_ids" json DEFAULT '[]' NOT NULL,
	"queue_before_shuffle" json DEFAULT 'null',
	"metadata" json DEFAULT 'null',
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "playback_session" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "playback_session_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"current_song_id" integer,
	"stopped_position" double precision DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "playback_session" ADD CONSTRAINT "playback_session_current_song_id_songs_id_fkey" FOREIGN KEY ("current_song_id") REFERENCES "songs"("id") ON DELETE SET NULL ON UPDATE CASCADE;