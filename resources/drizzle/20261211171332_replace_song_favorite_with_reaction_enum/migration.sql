CREATE TYPE "song_reaction" AS ENUM('neutral', 'liked', 'disliked');--> statement-breakpoint
ALTER TYPE "listenbrainz_operation_type" ADD VALUE 'feedback_hate';--> statement-breakpoint
ALTER TABLE "songs" RENAME COLUMN "is_favorite_updated_at" TO "reaction_updated_at";--> statement-breakpoint
DROP INDEX "idx_songs_favorite_updated_at";--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "reaction" "song_reaction" DEFAULT 'neutral'::"song_reaction" NOT NULL;--> statement-breakpoint
UPDATE "songs" SET "reaction" = 'liked'::"song_reaction" WHERE "is_favorite" = true;--> statement-breakpoint
ALTER TABLE "songs" DROP COLUMN "is_favorite";--> statement-breakpoint
CREATE INDEX "idx_songs_liked_updated_at" ON "songs" ("reaction_updated_at" DESC NULLS LAST) WHERE "reaction" = 'liked';--> statement-breakpoint
CREATE INDEX "idx_songs_disliked_updated_at" ON "songs" ("reaction_updated_at" DESC NULLS LAST) WHERE "reaction" = 'disliked';