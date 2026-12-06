CREATE TABLE `affiliate_clicks` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`list_id` text,
	`provider` text NOT NULL,
	`estimated_basket_cents` integer DEFAULT 0 NOT NULL,
	`estimated_commission_cents` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `aff_user_idx` ON `affiliate_clicks` (`user_id`);--> statement-breakpoint
CREATE TABLE `canonical_products` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`aisle` text NOT NULL,
	`base_unit` text NOT NULL,
	`typical_package_qty` real NOT NULL,
	`baseline_price_per_unit_micros` integer NOT NULL,
	`nutrition_per_100g` text NOT NULL,
	`grams_per_base_unit` real NOT NULL,
	`synonyms` text DEFAULT '[]' NOT NULL,
	`exclude_terms` text DEFAULT '[]' NOT NULL,
	`tags` text DEFAULT '[]' NOT NULL,
	`pantry_staple` integer DEFAULT false NOT NULL,
	`shelf_life_days` integer DEFAULT 7 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `canon_category_idx` ON `canonical_products` (`category`);--> statement-breakpoint
CREATE TABLE `circulars` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`external_id` text NOT NULL,
	`chain_slug` text NOT NULL,
	`chain_name` text NOT NULL,
	`title` text,
	`zip` text NOT NULL,
	`valid_from` integer NOT NULL,
	`valid_to` integer NOT NULL,
	`item_count` integer DEFAULT 0 NOT NULL,
	`fetched_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `circulars_ext_idx` ON `circulars` (`source`,`external_id`,`zip`);--> statement-breakpoint
CREATE INDEX `circulars_zip_idx` ON `circulars` (`zip`,`valid_to`);--> statement-breakpoint
CREATE TABLE `deal_votes` (
	`id` text PRIMARY KEY NOT NULL,
	`deal_id` text NOT NULL,
	`user_id` text NOT NULL,
	`vote` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`deal_id`) REFERENCES `deals`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `deal_votes_unique_idx` ON `deal_votes` (`deal_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `deals` (
	`id` text PRIMARY KEY NOT NULL,
	`circular_id` text NOT NULL,
	`source` text NOT NULL,
	`external_id` text NOT NULL,
	`chain_slug` text NOT NULL,
	`chain_name` text NOT NULL,
	`zip` text NOT NULL,
	`raw_name` text NOT NULL,
	`raw_price_text` text,
	`pre_price_text` text,
	`post_price_text` text,
	`sale_story` text,
	`image_url` text,
	`flipp_category` text,
	`canonical_id` text,
	`match_confidence` real DEFAULT 0 NOT NULL,
	`category` text DEFAULT 'Other' NOT NULL,
	`deal_type` text DEFAULT 'regular' NOT NULL,
	`price_cents` integer,
	`original_price_cents` integer,
	`qty_required` integer DEFAULT 1 NOT NULL,
	`package_qty` real,
	`package_unit` text,
	`price_per_unit_micros` integer,
	`discount_pct` real,
	`deal_score` real DEFAULT 0 NOT NULL,
	`conditions` text NOT NULL,
	`valid_from` integer NOT NULL,
	`valid_to` integer NOT NULL,
	`is_food` integer DEFAULT true NOT NULL,
	`dead_votes` integer DEFAULT 0 NOT NULL,
	`sold_out_votes` integer DEFAULT 0 NOT NULL,
	`verified_votes` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`circular_id`) REFERENCES `circulars`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`canonical_id`) REFERENCES `canonical_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `deals_ext_idx` ON `deals` (`source`,`external_id`,`zip`);--> statement-breakpoint
CREATE INDEX `deals_zip_valid_idx` ON `deals` (`zip`,`valid_to`);--> statement-breakpoint
CREATE INDEX `deals_canon_idx` ON `deals` (`canonical_id`);--> statement-breakpoint
CREATE INDEX `deals_chain_idx` ON `deals` (`chain_slug`);--> statement-breakpoint
CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`name` text NOT NULL,
	`props` text DEFAULT '{}' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `events_name_idx` ON `events` (`name`,`created_at`);--> statement-breakpoint
CREATE TABLE `household_members` (
	`household_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`joined_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	PRIMARY KEY(`household_id`, `user_id`),
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `households` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`invite_code` text NOT NULL,
	`owner_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `households_invite_code_unique` ON `households` (`invite_code`);--> statement-breakpoint
CREATE TABLE `ingestion_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`zip` text NOT NULL,
	`trigger` text NOT NULL,
	`status` text NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`circulars_seen` integer DEFAULT 0 NOT NULL,
	`items_seen` integer DEFAULT 0 NOT NULL,
	`deals_upserted` integer DEFAULT 0 NOT NULL,
	`matched` integer DEFAULT 0 NOT NULL,
	`error` text,
	`log` text DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `runs_zip_idx` ON `ingestion_runs` (`zip`,`started_at`);--> statement-breakpoint
CREATE TABLE `integration_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`provider` text NOT NULL,
	`access_token` text NOT NULL,
	`refresh_token` text,
	`expires_at` integer NOT NULL,
	`scope` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `integration_user_provider_idx` ON `integration_tokens` (`user_id`,`provider`);--> statement-breakpoint
CREATE TABLE `meal_plan_slots` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`day_index` integer NOT NULL,
	`meal_type` text NOT NULL,
	`recipe_id` text NOT NULL,
	`servings` integer NOT NULL,
	`cost_cents` integer DEFAULT 0 NOT NULL,
	`retail_cents` integer DEFAULT 0 NOT NULL,
	`deal_coverage_pct` real DEFAULT 0 NOT NULL,
	`macros` text,
	`why` text,
	FOREIGN KEY (`plan_id`) REFERENCES `meal_plans`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `slots_plan_idx` ON `meal_plan_slots` (`plan_id`,`day_index`);--> statement-breakpoint
CREATE TABLE `meal_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`created_by` text NOT NULL,
	`week_start` integer NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`constraints` text NOT NULL,
	`summary` text NOT NULL,
	`list_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `plans_household_idx` ON `meal_plans` (`household_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `pantry_items` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`canonical_id` text,
	`label` text NOT NULL,
	`qty` real,
	`unit` text,
	`added_by` text,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`canonical_id`) REFERENCES `canonical_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `pantry_household_idx` ON `pantry_items` (`household_id`);--> statement-breakpoint
CREATE TABLE `profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`zip` text,
	`lat` real,
	`lng` real,
	`city` text,
	`state` text,
	`radius_miles` real DEFAULT 5 NOT NULL,
	`household_size` integer DEFAULT 2 NOT NULL,
	`weekly_budget_cents` integer DEFAULT 12000 NOT NULL,
	`diet_tags` text DEFAULT '[]' NOT NULL,
	`allergens` text DEFAULT '[]' NOT NULL,
	`dislikes` text DEFAULT '[]' NOT NULL,
	`macro_targets` text,
	`meals_per_day` integer DEFAULT 3 NOT NULL,
	`max_stores` integer DEFAULT 2 NOT NULL,
	`max_prep_minutes` integer DEFAULT 45 NOT NULL,
	`excluded_store_ids` text DEFAULT '[]' NOT NULL,
	`onboarded` integer DEFAULT false NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `recipe_ingredients` (
	`id` text PRIMARY KEY NOT NULL,
	`recipe_id` text NOT NULL,
	`canonical_id` text NOT NULL,
	`qty` real NOT NULL,
	`optional` integer DEFAULT false NOT NULL,
	`note` text,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`canonical_id`) REFERENCES `canonical_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `ri_recipe_idx` ON `recipe_ingredients` (`recipe_id`);--> statement-breakpoint
CREATE TABLE `recipes` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`cuisine` text NOT NULL,
	`meal_type` text NOT NULL,
	`servings` integer DEFAULT 4 NOT NULL,
	`prep_minutes` integer NOT NULL,
	`cook_minutes` integer NOT NULL,
	`instructions` text NOT NULL,
	`diet_tags` text DEFAULT '[]' NOT NULL,
	`emoji` text DEFAULT '🍽️' NOT NULL,
	`source` text DEFAULT 'library' NOT NULL,
	`created_by` text
);
--> statement-breakpoint
CREATE INDEX `recipes_meal_idx` ON `recipes` (`meal_type`);--> statement-breakpoint
CREATE TABLE `shopping_list_items` (
	`id` text PRIMARY KEY NOT NULL,
	`list_id` text NOT NULL,
	`canonical_id` text,
	`deal_id` text,
	`store_id` text,
	`store_name` text,
	`label` text NOT NULL,
	`detail` text,
	`qty` real DEFAULT 1 NOT NULL,
	`unit_label` text,
	`est_price_cents` integer DEFAULT 0 NOT NULL,
	`retail_price_cents` integer DEFAULT 0 NOT NULL,
	`category` text DEFAULT 'Other' NOT NULL,
	`aisle` text DEFAULT 'Other' NOT NULL,
	`checked` integer DEFAULT false NOT NULL,
	`checked_by` text,
	`added_by` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`list_id`) REFERENCES `shopping_lists`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `list_items_list_idx` ON `shopping_list_items` (`list_id`);--> statement-breakpoint
CREATE TABLE `shopping_lists` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`plan_id` text,
	`name` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `lists_household_idx` ON `shopping_lists` (`household_id`,`status`);--> statement-breakpoint
CREATE TABLE `sponsorships` (
	`id` text PRIMARY KEY NOT NULL,
	`sponsor_name` text NOT NULL,
	`brand` text NOT NULL,
	`canonical_id` text NOT NULL,
	`boost_weight` real DEFAULT 0.15 NOT NULL,
	`max_price_premium_pct` real DEFAULT 0.05 NOT NULL,
	`cpm_cents` integer DEFAULT 0 NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`impressions` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`canonical_id`) REFERENCES `canonical_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `stores` (
	`id` text PRIMARY KEY NOT NULL,
	`chain_slug` text NOT NULL,
	`chain_name` text NOT NULL,
	`name` text NOT NULL,
	`address` text,
	`city` text,
	`state` text,
	`zip` text,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`location_precision` text DEFAULT 'exact' NOT NULL,
	`source` text NOT NULL,
	`external_id` text,
	`flipp_merchant_id` integer,
	`kroger_location_id` text,
	`loyalty_program` text,
	`logo_url` text,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `stores_chain_idx` ON `stores` (`chain_slug`);--> statement-breakpoint
CREATE INDEX `stores_geo_idx` ON `stores` (`lat`,`lng`);--> statement-breakpoint
CREATE UNIQUE INDEX `stores_ext_idx` ON `stores` (`source`,`external_id`);--> statement-breakpoint
CREATE TABLE `trips` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`list_id` text NOT NULL,
	`plan_id` text,
	`completed_by` text NOT NULL,
	`total_cents` integer NOT NULL,
	`retail_cents` integer NOT NULL,
	`savings_cents` integer NOT NULL,
	`item_count` integer NOT NULL,
	`meal_count` integer DEFAULT 0 NOT NULL,
	`household_size` integer DEFAULT 1 NOT NULL,
	`store_names` text DEFAULT '[]' NOT NULL,
	`share_slug` text NOT NULL,
	`share_enabled` integer DEFAULT true NOT NULL,
	`completed_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `trips_share_slug_unique` ON `trips` (`share_slug`);--> statement-breakpoint
CREATE INDEX `trips_household_idx` ON `trips` (`household_id`,`completed_at`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`name` text NOT NULL,
	`role` text DEFAULT 'user' NOT NULL,
	`plan` text DEFAULT 'free' NOT NULL,
	`plan_source` text DEFAULT 'none' NOT NULL,
	`plan_renews_at` integer,
	`plan_cancel_at` integer,
	`stripe_customer_id` text,
	`stripe_subscription_id` text,
	`household_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`last_seen_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_idx` ON `users` (`email`);--> statement-breakpoint
CREATE INDEX `users_household_idx` ON `users` (`household_id`);--> statement-breakpoint
CREATE TABLE `webhook_events` (
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`type` text NOT NULL,
	`processed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `zip_cache` (
	`zip` text PRIMARY KEY NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`city` text,
	`state` text,
	`fetched_at` integer NOT NULL
);
