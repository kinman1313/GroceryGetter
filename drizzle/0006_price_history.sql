CREATE TABLE `price_observations` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`external_id` text NOT NULL,
	`zip` text NOT NULL,
	`region` text NOT NULL,
	`week_key` text NOT NULL,
	`chain_slug` text NOT NULL,
	`chain_name` text NOT NULL,
	`raw_name` text NOT NULL,
	`raw_price_text` text,
	`canonical_id` text,
	`match_confidence` real DEFAULT 0 NOT NULL,
	`deal_type` text NOT NULL,
	`price_cents` integer,
	`original_price_cents` integer,
	`qty_required` integer DEFAULT 1 NOT NULL,
	`package_qty` real,
	`package_unit` text,
	`price_per_unit_micros` integer,
	`regular_per_unit_micros` integer,
	`loyalty_required` integer DEFAULT false NOT NULL,
	`rejected` integer DEFAULT false NOT NULL,
	`valid_from` integer NOT NULL,
	`valid_to` integer NOT NULL,
	`first_seen_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `price_obs_unique_idx` ON `price_observations` (`source`,`external_id`,`zip`,`week_key`);--> statement-breakpoint
CREATE INDEX `price_obs_lookup_idx` ON `price_observations` (`chain_slug`,`region`,`canonical_id`,`week_key`);--> statement-breakpoint
CREATE INDEX `price_obs_week_idx` ON `price_observations` (`week_key`);--> statement-breakpoint
ALTER TABLE `deals` ADD `history_regular_cents` integer;--> statement-breakpoint
-- Keep the live prices already collected: copy current deals into history (sample/demo ads and non-food excluded).
INSERT OR IGNORE INTO `price_observations` (`id`,`source`,`external_id`,`zip`,`region`,`week_key`,`chain_slug`,`chain_name`,`raw_name`,`raw_price_text`,`canonical_id`,`match_confidence`,`deal_type`,`price_cents`,`original_price_cents`,`qty_required`,`package_qty`,`package_unit`,`price_per_unit_micros`,`regular_per_unit_micros`,`loyalty_required`,`rejected`,`valid_from`,`valid_to`,`first_seen_at`,`last_seen_at`)
SELECT lower(hex(randomblob(16))), d.`source`, d.`external_id`, d.`zip`, substr(d.`zip`,1,3),
  date(d.`valid_from`/1000,'unixepoch','-' || ((CAST(strftime('%w', d.`valid_from`/1000,'unixepoch') AS INTEGER) + 4) % 7) || ' days'),
  d.`chain_slug`, d.`chain_name`, d.`raw_name`, d.`raw_price_text`, d.`canonical_id`, d.`match_confidence`, d.`deal_type`, d.`price_cents`,
  CASE WHEN d.`original_price_cents` > d.`price_cents` AND d.`original_price_cents` <= d.`price_cents` * 10 THEN d.`original_price_cents` END,
  d.`qty_required`, d.`package_qty`, d.`package_unit`, d.`price_per_unit_micros`,
  CASE WHEN d.`price_per_unit_micros` > 0 AND d.`original_price_cents` > d.`price_cents` AND d.`original_price_cents` <= d.`price_cents` * 10
    THEN CAST(round(d.`price_per_unit_micros` * 1.0 * d.`original_price_cents` / d.`price_cents`) AS INTEGER) END,
  CASE WHEN json_extract(d.`conditions`,'$.loyaltyRequired') THEN 1 ELSE 0 END,
  CASE WHEN d.`status` = 'dead' AND d.`dead_votes` > 0 THEN 1 ELSE 0 END,
  d.`valid_from`, d.`valid_to`, d.`created_at`, d.`created_at`
FROM `deals` d
WHERE d.`source` != 'demo' AND d.`is_food` = 1 AND d.`price_cents` IS NOT NULL;
