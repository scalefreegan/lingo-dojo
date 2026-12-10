ALTER TABLE "language_profiles" ADD COLUMN "native_language" text DEFAULT '' NOT NULL;
--> statement-breakpoint
-- 0028 backfill: each existing language is learned from its
-- learner's native language.
UPDATE "language_profiles" AS p SET "native_language" = l."native_language"
FROM "learners" AS l WHERE l."id" = p."learner_id";
