CREATE TABLE `price_observations` (
	`id` text PRIMARY KEY NOT NULL,
	`item_key` text NOT NULL,
	`item_name` text NOT NULL,
	`unit_price` integer NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`category_id` text,
	`date` text NOT NULL,
	`source` text DEFAULT 'shopping_list' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `price_observations_item_date_idx` ON `price_observations` (`item_key`,`date`);