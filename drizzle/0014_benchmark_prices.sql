CREATE TABLE `benchmark_prices` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`kind` text NOT NULL,
	`series_id` text NOT NULL,
	`canonical_id` text NOT NULL,
	`region` text NOT NULL,
	`period` text NOT NULL,
	`price_per_unit_micros` integer NOT NULL,
	`raw_price` real NOT NULL,
	`raw_unit` text NOT NULL,
	`raw_item` text NOT NULL,
	`sample_size` integer,
	`fetched_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `benchmark_unique_idx` ON `benchmark_prices` (`source`,`series_id`,`region`,`period`);--> statement-breakpoint
CREATE INDEX `benchmark_lookup_idx` ON `benchmark_prices` (`source`,`canonical_id`,`region`,`period`);