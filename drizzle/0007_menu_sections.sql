ALTER TABLE "menu_categories" ADD COLUMN IF NOT EXISTS "section" text DEFAULT 'food' NOT NULL;--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN IF NOT EXISTS "group_label" text DEFAULT '' NOT NULL;
