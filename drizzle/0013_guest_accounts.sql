ALTER TABLE `users` ADD `is_guest` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `users_guest_idx` ON `users` (`is_guest`,`last_seen_at`);