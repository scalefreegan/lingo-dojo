ALTER TABLE "learners" ADD COLUMN "avatar" text;--> statement-breakpoint
ALTER TABLE "learners" ADD CONSTRAINT "learners_avatar" CHECK ("learners"."avatar" ~ '^[a-z][a-z0-9-]{0,39}$');