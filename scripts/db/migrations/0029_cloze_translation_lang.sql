ALTER TABLE "cloze_items" ADD COLUMN "translation_lang" text;
--> statement-breakpoint
-- 0029 backfill: each translation is marked with the language
-- it is in: its language's native language now, else English ...
UPDATE "cloze_items" AS c SET "translation_lang" = coalesce(nullif(btrim(p."native_language"), ''), nullif(btrim(l."native_language"), ''), 'English')
FROM "language_profiles" AS p JOIN "learners" AS l ON l."id" = p."learner_id"
WHERE p."id" = c."language_profile_id" AND c."translation" IS NOT NULL;
--> statement-breakpoint
-- 0029 backfill, session lines: the native language their session recorded.
UPDATE "cloze_items" AS c SET "translation_lang" = btrim(v."native_language")
FROM "phrase_examples" AS e JOIN "turns" AS t ON t."id" = e."turn_id" JOIN "conversations" AS v ON v."id" = t."conversation_id"
WHERE e."id" = c."example_id" AND c."origin" = 'example' AND c."translation" IS NOT NULL AND btrim(v."native_language") <> '';
