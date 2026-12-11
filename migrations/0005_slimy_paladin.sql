CREATE TABLE `credit_cards` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`server_seq` integer NOT NULL,
	`updated_by` text,
	`client_updated_at` text NOT NULL,
	`deleted_at` text,
	`name` text NOT NULL,
	`closing_day` integer NOT NULL,
	`due_day` integer NOT NULL,
	`payment_account_id` text NOT NULL,
	`limit_cents` integer,
	`color` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`archived_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`payment_account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `credit_cards_sync_idx` ON `credit_cards` (`household_id`,`server_seq`);--> statement-breakpoint
ALTER TABLE `transactions` ADD `invoice_corrected` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `transactions_card_idx` ON `transactions` (`household_id`,`card_id`,`invoice_month`);