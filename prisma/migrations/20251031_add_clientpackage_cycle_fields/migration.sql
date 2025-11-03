-- Migration: add cycle fields to client_packages
-- Note: Do not execute here; owner will run this on server

ALTER TABLE `client_packages`
  ADD COLUMN `creditCycleInDays` INT NULL DEFAULT 30 AFTER `preferredRenewalDay`,
  ADD COLUMN `currentCycleStartDate` DATETIME NULL AFTER `creditCycleInDays`,
  ADD COLUMN `currentCycleEndDate` DATETIME NULL AFTER `currentCycleStartDate`,
  ADD COLUMN `status` VARCHAR(32) NOT NULL DEFAULT 'ACTIVE' AFTER `currentCycleEndDate`;

-- Optional indexes for querying by status and cycle end
CREATE INDEX `idx_client_packages_status` ON `client_packages` (`status`);
CREATE INDEX `idx_client_packages_cycle_end` ON `client_packages` (`currentCycleEndDate`);
