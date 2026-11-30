CREATE TABLE "grownup_pins" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"pin_hash" text NOT NULL,
	"fails" smallint DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "grownup_pins_fails" CHECK ("grownup_pins"."fails" between 0 and 10)
);
--> statement-breakpoint
CREATE TABLE "sticker_lessons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"learner_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"conversation_id" uuid,
	"submit_id" text,
	"reviews_through" bigint,
	"rounds" integer NOT NULL,
	"day" date NOT NULL,
	"earned" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sticker_lessons_id_learner" UNIQUE("id","learner_id"),
	CONSTRAINT "sticker_lessons_submit_id" UNIQUE("learner_id","submit_id"),
	CONSTRAINT "sticker_lessons_kind" CHECK ("sticker_lessons"."kind" in ('session', 'game')),
	CONSTRAINT "sticker_lessons_earned" CHECK ("sticker_lessons"."earned" between 0 and 10),
	CONSTRAINT "sticker_lessons_rounds" CHECK ("sticker_lessons"."rounds" >= 0),
	CONSTRAINT "sticker_lessons_shape" CHECK (("sticker_lessons"."kind" = 'game') = ("sticker_lessons"."submit_id" is not null) and ("sticker_lessons"."submit_id" is null) = ("sticker_lessons"."reviews_through" is null) and ("sticker_lessons"."kind" = 'session' or "sticker_lessons"."conversation_id" is null)),
	CONSTRAINT "sticker_lessons_submit" CHECK ("sticker_lessons"."submit_id" is null or "sticker_lessons"."submit_id" ~ '^[A-Za-z0-9_-]{8,64}$')
);
--> statement-breakpoint
CREATE TABLE "sticker_moves" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"learner_id" uuid NOT NULL,
	"sticker_id" uuid NOT NULL,
	"from_pile" text,
	"to_pile" text NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sticker_moves_from" CHECK ("sticker_moves"."from_pile" is null or "sticker_moves"."from_pile" in ('waiting', 'build', 'jar', 'removed', 'spent')),
	CONSTRAINT "sticker_moves_to" CHECK ("sticker_moves"."to_pile" in ('waiting', 'build', 'jar', 'removed', 'spent')),
	CONSTRAINT "sticker_moves_reason" CHECK ("sticker_moves"."reason" in ('earned', 'added', 'placed', 'moved', 'removed')),
	CONSTRAINT "sticker_moves_shape" CHECK (("sticker_moves"."from_pile" is null) = ("sticker_moves"."reason" in ('earned', 'added')) and ("sticker_moves"."from_pile" is null or "sticker_moves"."from_pile" <> "sticker_moves"."to_pile"))
);
--> statement-breakpoint
CREATE TABLE "stickers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"learner_id" uuid NOT NULL,
	"lesson_id" uuid,
	"source" text NOT NULL,
	"phrase_id" uuid,
	"word" text,
	"lang" text DEFAULT '' NOT NULL,
	"picture_file" text,
	"picture_type" text,
	"picture_stock_id" text,
	"picture_theme" text,
	"pile" text DEFAULT 'waiting' NOT NULL,
	"placed_at" timestamp with time zone,
	"note" text,
	"earned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stickers_id_learner" UNIQUE("id","learner_id"),
	CONSTRAINT "stickers_source" CHECK ("stickers"."source" in ('session', 'game', 'adjust')),
	CONSTRAINT "stickers_pile" CHECK ("stickers"."pile" in ('waiting', 'build', 'jar', 'removed', 'spent')),
	CONSTRAINT "stickers_lesson" CHECK (("stickers"."source" = 'adjust') = ("stickers"."lesson_id" is null)),
	CONSTRAINT "stickers_picture" CHECK (("stickers"."picture_file" is null) = ("stickers"."picture_type" is null) and ("stickers"."picture_file" is null or "stickers"."picture_file" ~ '^[0-9a-f]{64}$') and ("stickers"."picture_type" is null or "stickers"."picture_type" in ('image/png', 'image/webp', 'image/jpeg')) and ("stickers"."picture_stock_id" is null) = ("stickers"."picture_theme" is null) and ("stickers"."picture_stock_id" is null or ("stickers"."picture_file" is not null and "stickers"."picture_stock_id" ~ '^[a-z0-9][a-z0-9-]{0,47}$' and "stickers"."picture_theme" ~ '^[a-z0-9][a-z0-9.+-]{0,63}$'))),
	CONSTRAINT "stickers_word" CHECK ("stickers"."word" is not null or "stickers"."picture_file" is null)
);
--> statement-breakpoint
ALTER TABLE "grownup_pins" ADD CONSTRAINT "grownup_pins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sticker_lessons" ADD CONSTRAINT "sticker_lessons_learner_id_learners_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."learners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sticker_lessons" ADD CONSTRAINT "sticker_lessons_conversation_fk" FOREIGN KEY ("conversation_id","learner_id") REFERENCES "public"."conversations"("id","learner_id") ON DELETE SET NULL ("conversation_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sticker_moves" ADD CONSTRAINT "sticker_moves_learner_id_learners_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."learners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sticker_moves" ADD CONSTRAINT "sticker_moves_sticker_fk" FOREIGN KEY ("sticker_id","learner_id") REFERENCES "public"."stickers"("id","learner_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stickers" ADD CONSTRAINT "stickers_learner_id_learners_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."learners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stickers" ADD CONSTRAINT "stickers_lesson_fk" FOREIGN KEY ("lesson_id","learner_id") REFERENCES "public"."sticker_lessons"("id","learner_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stickers" ADD CONSTRAINT "stickers_phrase_fk" FOREIGN KEY ("phrase_id","learner_id") REFERENCES "public"."phrases"("id","learner_id") ON DELETE SET NULL ("phrase_id") ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sticker_lessons_conversation" ON "sticker_lessons" USING btree ("conversation_id") WHERE "sticker_lessons"."conversation_id" is not null;--> statement-breakpoint
CREATE INDEX "sticker_lessons_learner_day_idx" ON "sticker_lessons" USING btree ("learner_id","day");--> statement-breakpoint
CREATE INDEX "sticker_moves_learner_idx" ON "sticker_moves" USING btree ("learner_id","id");--> statement-breakpoint
CREATE INDEX "stickers_learner_idx" ON "stickers" USING btree ("learner_id","earned_at");--> statement-breakpoint
CREATE INDEX "stickers_lesson_idx" ON "stickers" USING btree ("lesson_id");