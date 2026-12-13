CREATE TABLE "families" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "family_members" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "family_members_user_family" UNIQUE("user_id","family_id"),
	CONSTRAINT "family_members_role" CHECK ("family_members"."role" in ('owner', 'grownup'))
);
--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD COLUMN "family_id" uuid;
--> statement-breakpoint
ALTER TABLE "grownup_pins" ADD COLUMN "family_id" uuid;
--> statement-breakpoint
ALTER TABLE "learners" ADD COLUMN "family_id" uuid;
--> statement-breakpoint
ALTER TABLE "prizes" ADD COLUMN "family_id" uuid;
--> statement-breakpoint
ALTER TABLE "family_members" ADD CONSTRAINT "family_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "family_members" ADD CONSTRAINT "family_members_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "family_members_family_idx" ON "family_members" USING btree ("family_id");
--> statement-breakpoint
ALTER TABLE "learners" ADD CONSTRAINT "learners_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- 0030 backfill: every account owns a family of its own, with its id.
INSERT INTO "families" ("id", "name", "created_at") SELECT "id", "username", "created_at" FROM "users";
--> statement-breakpoint
INSERT INTO "family_members" ("user_id", "family_id", "role", "created_at") SELECT "id", "id", 'owner', "created_at" FROM "users";
--> statement-breakpoint
UPDATE "learners" SET "family_id" = "user_id";
--> statement-breakpoint
UPDATE "auth_sessions" SET "family_id" = "user_id";
--> statement-breakpoint
UPDATE "prizes" SET "family_id" = "user_id";
--> statement-breakpoint
UPDATE "grownup_pins" SET "family_id" = "user_id";
