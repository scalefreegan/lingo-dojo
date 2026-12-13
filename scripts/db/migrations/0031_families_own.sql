ALTER TABLE "auth_sessions" DROP CONSTRAINT "auth_sessions_learner_fk";
--> statement-breakpoint
ALTER TABLE "grownup_pins" DROP CONSTRAINT "grownup_pins_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "learners" DROP CONSTRAINT "learners_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "prizes" DROP CONSTRAINT "prizes_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "prizes" DROP CONSTRAINT "prizes_only_for_fk";
--> statement-breakpoint
ALTER TABLE "learners" DROP CONSTRAINT "learners_id_user";
--> statement-breakpoint
DROP INDEX "learners_user_idx";
--> statement-breakpoint
DROP INDEX "prizes_user_idx";
--> statement-breakpoint
ALTER TABLE "auth_sessions" ALTER COLUMN "family_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "grownup_pins" DROP COLUMN "user_id";
--> statement-breakpoint
ALTER TABLE "grownup_pins" ADD PRIMARY KEY ("family_id");
--> statement-breakpoint
ALTER TABLE "grownup_pins" ALTER COLUMN "family_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "learners" ALTER COLUMN "family_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "prizes" ALTER COLUMN "family_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "learners" ADD CONSTRAINT "learners_id_family" UNIQUE("id","family_id");
--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_member_fk" FOREIGN KEY ("user_id","family_id") REFERENCES "public"."family_members"("user_id","family_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_learner_fk" FOREIGN KEY ("learner_id","family_id") REFERENCES "public"."learners"("id","family_id") ON DELETE SET NULL ("learner_id") ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "grownup_pins" ADD CONSTRAINT "grownup_pins_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "prizes" ADD CONSTRAINT "prizes_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "prizes" ADD CONSTRAINT "prizes_only_for_fk" FOREIGN KEY ("only_for_learner_id","family_id") REFERENCES "public"."learners"("id","family_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "learners_family_idx" ON "learners" USING btree ("family_id");
--> statement-breakpoint
CREATE INDEX "prizes_family_idx" ON "prizes" USING btree ("family_id","created_at");
--> statement-breakpoint
ALTER TABLE "learners" DROP COLUMN "user_id";
--> statement-breakpoint
ALTER TABLE "prizes" DROP COLUMN "user_id";
