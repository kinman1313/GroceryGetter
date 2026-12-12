CREATE TABLE `receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`user_id` text NOT NULL,
	`list_id` text,
	`trip_id` text,
	`status` text DEFAULT 'scanned' NOT NULL,
	`method` text NOT NULL,
	`store_name` text,
	`chain_slug` text,
	`chain_name` text,
	`store_zip` text,
	`purchased_at` integer,
	`subtotal_cents` integer,
	`tax_cents` integer,
	`total_cents` integer,
	`printed_savings_cents` integer,
	`items` text DEFAULT '[]' NOT NULL,
	`parts` integer DEFAULT 1 NOT NULL,
	`prices_recorded` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `receipts_household_idx` ON `receipts` (`household_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `trips` ADD `receipt_id` text;--> statement-breakpoint
ALTER TABLE `trips` ADD `tax_cents` integer;