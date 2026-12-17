CREATE TABLE `recurring_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`server_seq` integer NOT NULL,
	`updated_by` text,
	`client_updated_at` text NOT NULL,
	`deleted_at` text,
	`kind` text NOT NULL,
	`description` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`category_id` text NOT NULL,
	`account_id` text NOT NULL,
	`card_id` text,
	`member_id` text NOT NULL,
	`tag_ids` text DEFAULT '[]' NOT NULL,
	`frequency` text NOT NULL,
	`day_of_month` integer NOT NULL,
	`month_of_year` integer,
	`start_date` text NOT NULL,
	`end_date` text,
	`active` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `recurring_rules_sync_idx` ON `recurring_rules` (`household_id`,`server_seq`);--> statement-breakpoint
ALTER TABLE `transactions` ADD `recurring_rule_id` text;