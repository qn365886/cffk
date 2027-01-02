ALTER TABLE `siteSetting` ADD `tgReportBotToken` text;--> statement-breakpoint
ALTER TABLE `siteSetting` ADD `tgExpireBotToken` text;--> statement-breakpoint
ALTER TABLE `siteSetting` ADD `tgChatId` text;--> statement-breakpoint
CREATE TABLE `pageView` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`day` text NOT NULL,
	`path` text NOT NULL,
	`country` text,
	`refererHost` text,
	`createdAt` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `pageView_day_idx` ON `pageView` (`day`);
