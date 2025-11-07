This migration introduces cash-basis payment status fields for packages and subscriptions.

Changes
- client_packages: add paymentStatus (PENDING|PAID|OVERDUE), drop legacy status
- client_subscriptions: add paymentStatus (PENDING|PAID|OVERDUE), drop legacy status

Why
- Decouple contract lifecycle from cash recognition. Revenue will be recognized only when payments are confirmed.

Manual considerations
- Review application code to replace references to `status` in ClientPackage/ClientSubscription with `paymentStatus` where appropriate.
- Ensure APIs set `paymentStatus = 'PENDING'` on sale, and switch to `PAID` on payment confirmation.
- Consider a one-time backfill to set paymentStatus for existing rows.
