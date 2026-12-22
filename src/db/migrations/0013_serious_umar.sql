CREATE INDEX `transactions_date_order_idx` ON `transactions` (`date`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `transactions_reviewed_date_idx` ON `transactions` (`is_reviewed`,`date`);