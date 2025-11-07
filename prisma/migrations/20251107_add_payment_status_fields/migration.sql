-- Migration: add paymentStatus to client_packages and client_subscriptions; remove legacy status fields
-- Date: 2025-11-07
-- NOTE: Backup data from status if needed before dropping.

ALTER TABLE `client_packages`
  DROP COLUMN `status`,
  ADD COLUMN `paymentStatus` VARCHAR(20) NOT NULL DEFAULT 'PENDING' AFTER `currentCycleEndDate`;

ALTER TABLE `client_subscriptions`
  DROP COLUMN `status`,
  ADD COLUMN `paymentStatus` VARCHAR(20) NOT NULL DEFAULT 'PENDING' AFTER `preferredRenewalDay`;

-- Optional data migration guidance (not executed automatically):
-- If you want to map previous statuses to paymentStatus, you could run something like:
-- UPDATE client_packages SET paymentStatus = 'PAID' WHERE purchasedAt IS NOT NULL; -- simplistic heuristic
-- UPDATE client_subscriptions SET paymentStatus = 'PAID' WHERE startDate IS NOT NULL;

-- You may also need to adjust any foreign keys, views or stored procedures referencing the old `status` columns.
