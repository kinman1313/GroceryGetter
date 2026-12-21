ALTER TABLE `profiles` ADD `cuisine_prefs` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `profiles` ADD `cooking_skill` text DEFAULT 'everyday' NOT NULL;--> statement-breakpoint
ALTER TABLE `profiles` ADD `adventurousness` text DEFAULT 'mix' NOT NULL;