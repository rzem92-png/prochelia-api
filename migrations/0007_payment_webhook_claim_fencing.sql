-- Lease fencing for payment webhook worker ownership.
-- Apply only via reviewed migration workflow.
ALTER TABLE payment_webhook_claims ADD COLUMN claim_token TEXT;
