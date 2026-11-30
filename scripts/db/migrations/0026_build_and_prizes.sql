CREATE TABLE "build_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"learner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"pieces" integer NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"handed_over_at" timestamp with time zone,
	CONSTRAINT "build_goals_id_learner" UNIQUE("id","learner_id"),
	CONSTRAINT "build_goals_kind" CHECK ("build_goals"."kind" in ('bricks', 'cars', 'other')),
	CONSTRAINT "build_goals_pieces" CHECK ("build_goals"."pieces" between 5 and 500),
	CONSTRAINT "build_goals_name" CHECK (char_length("build_goals"."name") between 1 and 40),
	CONSTRAINT "build_goals_note" CHECK ("build_goals"."note" is null or char_length("build_goals"."note") between 1 and 120)
);
--> statement-breakpoint
CREATE TABLE "prizes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"icon" text NOT NULL,
	"cost" integer NOT NULL,
	"only_for_learner_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "prizes_name" CHECK (char_length("prizes"."name") between 1 and 24),
	CONSTRAINT "prizes_icon" CHECK ("prizes"."icon" ~ '^[a-z][a-z-]{0,23}$'),
	CONSTRAINT "prizes_cost" CHECK ("prizes"."cost" between 1 and 999)
);
--> statement-breakpoint
CREATE TABLE "redemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"learner_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"prize_id" uuid,
	"goal_id" uuid,
	"name" text NOT NULL,
	"icon" text NOT NULL,
	"cost" integer NOT NULL,
	"submit_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "redemptions_submit_id" UNIQUE("learner_id","submit_id"),
	CONSTRAINT "redemptions_id_learner" UNIQUE("id","learner_id"),
	CONSTRAINT "redemptions_kind" CHECK ("redemptions"."kind" in ('prize', 'build')),
	CONSTRAINT "redemptions_shape" CHECK (("redemptions"."kind" = 'build') = ("redemptions"."goal_id" is not null) and ("redemptions"."kind" = 'prize' or "redemptions"."prize_id" is null) and ("redemptions"."kind" = 'prize') = ("redemptions"."submit_id" is not null)),
	CONSTRAINT "redemptions_submit" CHECK ("redemptions"."submit_id" is null or "redemptions"."submit_id" ~ '^[A-Za-z0-9_-]{8,64}$'),
	CONSTRAINT "redemptions_cost" CHECK ("redemptions"."cost" between 1 and 999)
);
--> statement-breakpoint
ALTER TABLE "sticker_moves" DROP CONSTRAINT "sticker_moves_reason";--> statement-breakpoint
ALTER TABLE "sticker_moves" ADD COLUMN "redemption_id" uuid;--> statement-breakpoint
ALTER TABLE "build_goals" ADD CONSTRAINT "build_goals_learner_id_learners_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."learners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prizes" ADD CONSTRAINT "prizes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prizes" ADD CONSTRAINT "prizes_only_for_fk" FOREIGN KEY ("only_for_learner_id","user_id") REFERENCES "public"."learners"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_learner_id_learners_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."learners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_prize_id_prizes_id_fk" FOREIGN KEY ("prize_id") REFERENCES "public"."prizes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_goal_fk" FOREIGN KEY ("goal_id","learner_id") REFERENCES "public"."build_goals"("id","learner_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "build_goals_live" ON "build_goals" USING btree ("learner_id") WHERE "build_goals"."handed_over_at" is null;--> statement-breakpoint
CREATE INDEX "prizes_user_idx" ON "prizes" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "redemptions_goal" ON "redemptions" USING btree ("goal_id") WHERE "redemptions"."goal_id" is not null;--> statement-breakpoint
CREATE INDEX "redemptions_learner_idx" ON "redemptions" USING btree ("learner_id","created_at");--> statement-breakpoint
ALTER TABLE "sticker_moves" ADD CONSTRAINT "sticker_moves_redemption_fk" FOREIGN KEY ("redemption_id","learner_id") REFERENCES "public"."redemptions"("id","learner_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sticker_moves" ADD CONSTRAINT "sticker_moves_spend" CHECK (("sticker_moves"."to_pile" = 'spent') = ("sticker_moves"."reason" in ('spent', 'built')) and ("sticker_moves"."reason" in ('spent', 'built')) = ("sticker_moves"."redemption_id" is not null) and ("sticker_moves"."reason" <> 'spent' or "sticker_moves"."from_pile" = 'jar') and ("sticker_moves"."reason" <> 'built' or "sticker_moves"."from_pile" = 'build'));--> statement-breakpoint
ALTER TABLE "sticker_moves" ADD CONSTRAINT "sticker_moves_reason" CHECK ("sticker_moves"."reason" in ('earned', 'added', 'placed', 'moved', 'removed', 'spent', 'built'));