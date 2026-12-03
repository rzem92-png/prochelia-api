-- Financial audit evidence is append-only. Corrections must be represented
-- by a new compensating audit event, never by rewriting historical evidence.
CREATE TRIGGER IF NOT EXISTS trg_payment_audit_no_update
BEFORE UPDATE ON payment_audit
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_AUDIT_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS trg_payment_audit_no_delete
BEFORE DELETE ON payment_audit
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_AUDIT_APPEND_ONLY');
END;
