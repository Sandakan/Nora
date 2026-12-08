CREATE TYPE "listenbrainz_operation_type" AS ENUM('listen', 'feedback_love', 'feedback_unlove');--> statement-breakpoint
CREATE TYPE "listenbrainz_queue_status" AS ENUM('pending', 'sending', 'failed');--> statement-breakpoint
CREATE TABLE "albums_listenbrainz_tags" (
	"album_id" integer,
	"tag_id" integer,
	"weight" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "albums_listenbrainz_tags_pkey" PRIMARY KEY("album_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "artist_similarities" (
	"artist_id" integer,
	"similar_artist_id" integer,
	"match_score" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artist_similarities_pkey" PRIMARY KEY("artist_id","similar_artist_id")
);
--> statement-breakpoint
CREATE TABLE "artists_listenbrainz_tags" (
	"artist_id" integer,
	"tag_id" integer,
	"weight" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artists_listenbrainz_tags_pkey" PRIMARY KEY("artist_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "listenbrainz_queue" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "listenbrainz_queue_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"operation_type" "listenbrainz_operation_type" NOT NULL,
	"status" "listenbrainz_queue_status" DEFAULT 'pending'::"listenbrainz_queue_status" NOT NULL,
	"song_id" integer,
	"listened_at" integer,
	"track_name" varchar(4096),
	"artist_name" text,
	"release_name" varchar(1024),
	"recording_mbid" varchar(64),
	"artist_mbids" jsonb DEFAULT 'null',
	"release_mbid" varchar(64),
	"isrc" varchar(64),
	"duration_ms" integer,
	"track_number" integer,
	"disc_number" integer,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_listenbrainz_queue_retry_count_non_negative" CHECK ("retry_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "listenbrainz_tags" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "listenbrainz_tags_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" varchar(255) NOT NULL,
	"name_ci" citext GENERATED ALWAYS AS ("listenbrainz_tags"."name"::citext) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "song_similarities" (
	"song_id" integer,
	"similar_song_id" integer,
	"match_score" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "song_similarities_pkey" PRIMARY KEY("song_id","similar_song_id")
);
--> statement-breakpoint
CREATE TABLE "songs_listenbrainz_tags" (
	"song_id" integer,
	"tag_id" integer,
	"weight" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "songs_listenbrainz_tags_pkey" PRIMARY KEY("song_id","tag_id")
);
--> statement-breakpoint
ALTER TABLE "song_audio_features" ADD COLUMN "global_listeners" integer;--> statement-breakpoint
ALTER TABLE "song_audio_features" ADD COLUMN "global_playcount" integer;--> statement-breakpoint
ALTER TABLE "song_audio_features" ADD COLUMN "listenbrainz_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "send_song_scrobbling_data_to_listenbrainz" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "send_now_playing_song_data_to_listenbrainz" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "send_song_favorites_data_to_listenbrainz" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "listenbrainz_username" varchar(255);--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "listenbrainz_token" text;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "listenbrainz_server_url" text;--> statement-breakpoint
CREATE INDEX "idx_albums_listenbrainz_tags_tag_id" ON "albums_listenbrainz_tags" ("tag_id");--> statement-breakpoint
CREATE INDEX "idx_artist_similarities_artist_score" ON "artist_similarities" ("artist_id","match_score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_artists_listenbrainz_tags_tag_id" ON "artists_listenbrainz_tags" ("tag_id");--> statement-breakpoint
CREATE INDEX "idx_listenbrainz_queue_status_created_at" ON "listenbrainz_queue" ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_listenbrainz_tags_name_ci" ON "listenbrainz_tags" ("name_ci");--> statement-breakpoint
CREATE INDEX "idx_song_audio_features_lb_synced" ON "song_audio_features" ("listenbrainz_synced_at") WHERE "listenbrainz_synced_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_song_similarities_song_score" ON "song_similarities" ("song_id","match_score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_songs_listenbrainz_tags_tag_id" ON "songs_listenbrainz_tags" ("tag_id");--> statement-breakpoint
ALTER TABLE "albums_listenbrainz_tags" ADD CONSTRAINT "albums_listenbrainz_tags_album_id_albums_id_fkey" FOREIGN KEY ("album_id") REFERENCES "albums"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "albums_listenbrainz_tags" ADD CONSTRAINT "albums_listenbrainz_tags_tag_id_listenbrainz_tags_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "listenbrainz_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artist_similarities" ADD CONSTRAINT "artist_similarities_artist_id_artists_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artists"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artist_similarities" ADD CONSTRAINT "artist_similarities_similar_artist_id_artists_id_fkey" FOREIGN KEY ("similar_artist_id") REFERENCES "artists"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artists_listenbrainz_tags" ADD CONSTRAINT "artists_listenbrainz_tags_artist_id_artists_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artists"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "artists_listenbrainz_tags" ADD CONSTRAINT "artists_listenbrainz_tags_tag_id_listenbrainz_tags_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "listenbrainz_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "listenbrainz_queue" ADD CONSTRAINT "listenbrainz_queue_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "song_similarities" ADD CONSTRAINT "song_similarities_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "song_similarities" ADD CONSTRAINT "song_similarities_similar_song_id_songs_id_fkey" FOREIGN KEY ("similar_song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "songs_listenbrainz_tags" ADD CONSTRAINT "songs_listenbrainz_tags_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "songs_listenbrainz_tags" ADD CONSTRAINT "songs_listenbrainz_tags_tag_id_listenbrainz_tags_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "listenbrainz_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;