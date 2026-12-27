ALTER TABLE `profiles` ADD `weekly_digest_opt_in` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `last_digest_week` text;