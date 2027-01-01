CREATE TABLE `subscriptionEntitlement` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tokenHash` text NOT NULL,
	`orderId` integer,
	`ownerUserId` text,
	`productSkuId` integer,
	`planNameSnapshot` text DEFAULT '' NOT NULL,
	`durationDays` integer,
	`trafficQuotaBytes` integer,
	`trafficReset` text DEFAULT 'MONTHLY' NOT NULL,
	`upstreamUrlCipher` text NOT NULL,
	`upstreamUrlHash` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`startsAt` integer,
	`expiresAt` integer,
	`upstreamRemainingBytes` integer,
	`upstreamResetDays` integer,
	`upstreamExpiresAt` integer,
	`upstreamInfoUpdatedAt` integer,
	`lastFetchStatus` text,
	`lastFetchError` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`ownerUserId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`productSkuId`) REFERENCES `productSku`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `subscriptionEntitlement_tokenHash_unique` ON `subscriptionEntitlement` (`tokenHash`);--> statement-breakpoint
CREATE UNIQUE INDEX `subscriptionEntitlement_upstreamUrlHash_unique` ON `subscriptionEntitlement` (`upstreamUrlHash`);--> statement-breakpoint
CREATE INDEX `subscriptionEntitlement_owner_status_idx` ON `subscriptionEntitlement` (`ownerUserId`,`status`);--> statement-breakpoint
CREATE INDEX `subscriptionEntitlement_status_expiresAt_idx` ON `subscriptionEntitlement` (`status`,`expiresAt`);--> statement-breakpoint
CREATE INDEX `subscriptionEntitlement_orderId_idx` ON `subscriptionEntitlement` (`orderId`);--> statement-breakpoint
CREATE TABLE `subscriptionNodeName` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entitlementId` integer NOT NULL,
	`matchKey` text NOT NULL,
	`fallbackKey` text NOT NULL,
	`displayName` text NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`entitlementId`) REFERENCES `subscriptionEntitlement`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `subscriptionNodeName_entitlement_match_unique` ON `subscriptionNodeName` (`entitlementId`,`matchKey`);--> statement-breakpoint
CREATE INDEX `subscriptionNodeName_entitlement_idx` ON `subscriptionNodeName` (`entitlementId`);