ALTER TABLE "cloze_items" ADD COLUMN "translation_lang" text;
--> statement-breakpoint
-- 0029 backfill: each translation is in its language's
-- native language.
UPDATE "cloze_items" AS c SET "translation_lang" = coalesce(nullif(btrim(p."native_language"), ''), l."native_language")
FROM "language_profiles" AS p JOIN "learners" AS l ON l."id" = p."learner_id"
WHERE p."id" = c."language_profile_id" AND c."translation" IS NOT NULL;
