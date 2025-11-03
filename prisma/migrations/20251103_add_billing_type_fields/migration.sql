-- Migration: add billingType fields to packages

ALTER TABLE `service_packages`
  ADD COLUMN `billingType` VARCHAR(20) NOT NULL DEFAULT 'PREPAID' AFTER `defaultCredits`;

ALTER TABLE `client_packages`
  ADD COLUMN `billingType` VARCHAR(20) NOT NULL DEFAULT 'PREPAID' AFTER `status`;

-- Indexes may be useful for filtering by billingType in future
CREATE INDEX `idx_service_packages_billingType` ON `service_packages` (`billingType`);
CREATE INDEX `idx_client_packages_billingType` ON `client_packages` (`billingType`);
