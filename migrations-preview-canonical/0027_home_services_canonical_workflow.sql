-- BELYBUZ HOME SERVICES — tenant-bound operational foundation v1.
-- Schema only: no route or booking/payment executor is enabled by this migration.
-- All evidence binaries and address/access details stay in private object storage;
-- this database stores opaque object keys and minimal workflow metadata.

CREATE TABLE IF NOT EXISTS home_service_requests (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  client_user_id TEXT NOT NULL,
  service_code TEXT NOT NULL CHECK (length(trim(service_code)) BETWEEN 2 AND 80),
  details_object_key TEXT,
  address_object_key TEXT,
  requested_start_at TEXT,
  requested_end_at TEXT,
  urgency TEXT NOT NULL DEFAULT 'NORMAL'
    CHECK (urgency IN ('LOW','NORMAL','HIGH','EMERGENCY')),
  safety_review_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (safety_review_status IN ('PENDING','CLEARED','ESCALATED')),
  safety_reviewed_by_user_id TEXT,
  status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED','QUALIFYING','QUOTED','ACCEPTED','SCHEDULED','IN_PROGRESS','COMPLETED','CANCELLED','DISPUTED')),
  idempotency_key TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, client_user_id, idempotency_key),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, client_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, safety_reviewed_by_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  CHECK (requested_end_at IS NULL OR requested_start_at IS NULL OR requested_end_at > requested_start_at)
);

CREATE INDEX IF NOT EXISTS idx_home_service_requests_tenant_status
  ON home_service_requests(organization_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_home_service_requests_client
  ON home_service_requests(organization_id, client_user_id, created_at);

CREATE TRIGGER IF NOT EXISTS trg_home_service_request_status_transitions
BEFORE UPDATE OF status ON home_service_requests
WHEN NOT (
  (OLD.status='SUBMITTED' AND NEW.status IN ('QUALIFYING','CANCELLED')) OR
  (OLD.status='QUALIFYING' AND NEW.status IN ('QUOTED','CANCELLED')) OR
  (OLD.status='QUOTED' AND NEW.status IN ('ACCEPTED','CANCELLED')) OR
  (OLD.status='ACCEPTED' AND NEW.status IN ('SCHEDULED','CANCELLED','DISPUTED')) OR
  (OLD.status='SCHEDULED' AND NEW.status IN ('IN_PROGRESS','CANCELLED','DISPUTED')) OR
  (OLD.status='IN_PROGRESS' AND NEW.status IN ('COMPLETED','DISPUTED')) OR
  (OLD.status='COMPLETED' AND NEW.status='DISPUTED')
)
BEGIN SELECT RAISE(ABORT, 'INVALID_HOME_SERVICE_REQUEST_STATUS_TRANSITION'); END;

CREATE TABLE IF NOT EXISTS home_service_quotes (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  currency TEXT NOT NULL DEFAULT 'EUR' CHECK (currency = 'EUR'),
  total_amount_minor INTEGER NOT NULL CHECK (total_amount_minor >= 0),
  provider_amount_minor INTEGER NOT NULL CHECK (provider_amount_minor >= 0),
  platform_fee_minor INTEGER NOT NULL CHECK (platform_fee_minor >= 0),
  pricing_basis_object_key TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT','ISSUED','ACCEPTED','DECLINED','EXPIRED','CANCELLED')),
  valid_until TEXT,
  reviewed_by_user_id TEXT,
  accepted_by_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, request_id, version),
  FOREIGN KEY (organization_id, request_id)
    REFERENCES home_service_requests(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, reviewed_by_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, accepted_by_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  CHECK (total_amount_minor = provider_amount_minor + platform_fee_minor),
  CHECK (status <> 'ACCEPTED' OR accepted_by_user_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_home_service_quotes_request
  ON home_service_quotes(organization_id, request_id, version DESC);

CREATE TRIGGER IF NOT EXISTS trg_home_service_quote_initial_state
BEFORE INSERT ON home_service_quotes
WHEN NEW.status <> 'DRAFT'
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_QUOTE_MUST_START_DRAFT'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_quote_acceptance
BEFORE UPDATE OF status ON home_service_quotes
WHEN NEW.status='ACCEPTED' AND (
  OLD.status <> 'ISSUED'
  OR NOT EXISTS (
    SELECT 1 FROM home_service_requests r
     WHERE r.organization_id=NEW.organization_id AND r.id=NEW.request_id
       AND r.client_user_id=NEW.accepted_by_user_id
       AND r.status='QUOTED' AND r.safety_review_status='CLEARED'
  )
)
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_QUOTE_REQUIRES_REQUEST_CLIENT_ACCEPTANCE'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_quote_status_transitions
BEFORE UPDATE OF status ON home_service_quotes
WHEN NOT (
  (OLD.status='DRAFT' AND NEW.status IN ('ISSUED','CANCELLED') AND
    (NEW.status <> 'ISSUED' OR (NEW.reviewed_by_user_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM organization_memberships m
       WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.reviewed_by_user_id
         AND m.status='active' AND m.role IN ('OWNER','MANAGER')
    )))) OR
  (OLD.status='ISSUED' AND NEW.status IN ('ACCEPTED','DECLINED','EXPIRED','CANCELLED'))
)
BEGIN SELECT RAISE(ABORT, 'INVALID_HOME_SERVICE_QUOTE_STATUS_TRANSITION'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_quote_issue_requires_ready_request
BEFORE UPDATE OF status ON home_service_quotes
WHEN NEW.status='ISSUED' AND OLD.status='DRAFT'
 AND NOT EXISTS (
   SELECT 1 FROM home_service_requests r
    WHERE r.organization_id=NEW.organization_id AND r.id=NEW.request_id
      AND r.status='QUALIFYING' AND r.safety_review_status='CLEARED'
 )
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_QUOTE_REQUIRES_QUALIFIED_SAFETY_CLEARED_REQUEST'); END;

CREATE TABLE IF NOT EXISTS home_service_provider_checks (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  check_type TEXT NOT NULL CHECK (check_type IN ('SKILL','INSURANCE','IDENTITY','RIGHT_TO_WORK')),
  scope_code TEXT NOT NULL DEFAULT '*',
  outcome TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (outcome IN ('PENDING','PASS','FAIL','NOT_APPLICABLE')),
  evidence_object_key TEXT,
  checked_at TEXT,
  expires_at TEXT,
  reviewed_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, provider_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, reviewed_by_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_home_service_provider_checks_latest
  ON home_service_provider_checks(organization_id, provider_user_id, check_type, scope_code, checked_at, created_at);

CREATE TRIGGER IF NOT EXISTS trg_home_service_provider_check_roles
BEFORE INSERT ON home_service_provider_checks
WHEN NOT EXISTS (
  SELECT 1 FROM organization_memberships p
   WHERE p.organization_id=NEW.organization_id AND p.user_id=NEW.provider_user_id
     AND p.status='active' AND p.role='PROVIDER'
) OR NOT EXISTS (
  SELECT 1 FROM organization_memberships r
   WHERE r.organization_id=NEW.organization_id AND r.user_id=NEW.reviewed_by_user_id
     AND r.status='active' AND r.role IN ('OWNER','MANAGER')
)
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_PROVIDER_CHECK_ROLE_DENIED');
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_provider_checks_no_update
BEFORE UPDATE ON home_service_provider_checks
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_PROVIDER_CHECKS_APPEND_ONLY'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_provider_checks_no_delete
BEFORE DELETE ON home_service_provider_checks
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_PROVIDER_CHECKS_APPEND_ONLY'); END;

CREATE TABLE IF NOT EXISTS home_service_provider_check_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  provider_check_id TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type='PROVIDER_CHECK_RECORDED'),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id, provider_check_id)
    REFERENCES home_service_provider_checks(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, provider_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, actor_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_home_service_provider_check_events_provider
  ON home_service_provider_check_events(organization_id, provider_user_id, created_at);

CREATE TRIGGER IF NOT EXISTS trg_home_service_provider_check_audit
AFTER INSERT ON home_service_provider_checks
BEGIN
  INSERT INTO home_service_provider_check_events(id,organization_id,provider_check_id,provider_user_id,actor_user_id,event_type,metadata_json)
  VALUES(lower(hex(randomblob(16))),NEW.organization_id,NEW.id,NEW.provider_user_id,NEW.reviewed_by_user_id,
         'PROVIDER_CHECK_RECORDED',
         json_object('check_type',NEW.check_type,'scope_code',NEW.scope_code,'outcome',NEW.outcome));
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_provider_check_events_no_update
BEFORE UPDATE ON home_service_provider_check_events
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_PROVIDER_CHECK_EVENTS_APPEND_ONLY'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_provider_check_events_no_delete
BEFORE DELETE ON home_service_provider_check_events
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_PROVIDER_CHECK_EVENTS_APPEND_ONLY'); END;

CREATE TABLE IF NOT EXISTS home_service_assignments (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  quote_id TEXT,
  provider_user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PROPOSED'
    CHECK (status IN ('PROPOSED','ACCEPTED','DECLINED','CANCELLED','REPLACED')),
  proposed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  accepted_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, request_id)
    REFERENCES home_service_requests(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, quote_id)
    REFERENCES home_service_quotes(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, provider_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_home_service_assignments_request
  ON home_service_assignments(organization_id, request_id, status);

-- Prevent concurrent active proposals/assignments for the same request.
CREATE UNIQUE INDEX IF NOT EXISTS uq_home_service_assignment_active_request
  ON home_service_assignments(organization_id, request_id)
  WHERE status IN ('PROPOSED','ACCEPTED');

CREATE TRIGGER IF NOT EXISTS trg_home_service_assignment_status_transitions
BEFORE UPDATE OF status ON home_service_assignments
WHEN NOT (
  (OLD.status='PROPOSED' AND NEW.status IN ('ACCEPTED','DECLINED','CANCELLED')) OR
  (OLD.status='ACCEPTED' AND NEW.status IN ('CANCELLED','REPLACED'))
)
BEGIN SELECT RAISE(ABORT, 'INVALID_HOME_SERVICE_ASSIGNMENT_STATUS_TRANSITION'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_assignment_initial_state
BEFORE INSERT ON home_service_assignments
WHEN NEW.status <> 'PROPOSED'
 OR NOT EXISTS (
   SELECT 1 FROM organization_memberships m
    WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.provider_user_id
      AND m.status='active' AND m.role='PROVIDER'
 )
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_ASSIGNMENT_MUST_START_PROPOSED_FOR_ACTIVE_PROVIDER');
END;

-- The newest record for each required check type governs eligibility.
-- Appending a newer FAIL/PENDING/expired check revokes eligibility; older PASS
-- rows cannot be counted to bypass a missing or failed current check.
CREATE TRIGGER IF NOT EXISTS trg_home_service_assignment_eligibility
BEFORE UPDATE OF status ON home_service_assignments
WHEN NEW.status='ACCEPTED' AND OLD.status<>'ACCEPTED'
 AND NOT EXISTS (
   SELECT 1 FROM home_service_requests r
    WHERE r.organization_id=NEW.organization_id AND r.id=NEW.request_id
      AND r.status='ACCEPTED' AND r.safety_review_status='CLEARED'
      AND EXISTS (
        SELECT 1 FROM home_service_quotes q
         WHERE q.organization_id=NEW.organization_id AND q.id=NEW.quote_id
           AND q.request_id=NEW.request_id AND q.status='ACCEPTED'
      )
      AND EXISTS (
        SELECT 1 FROM organization_memberships m
         WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.provider_user_id
           AND m.status='active' AND m.role='PROVIDER'
      )
      AND EXISTS (
        SELECT 1 FROM home_service_provider_checks c
         WHERE c.organization_id=NEW.organization_id AND c.provider_user_id=NEW.provider_user_id
           AND c.check_type='SKILL' AND c.scope_code=r.service_code
           AND c.outcome='PASS' AND c.checked_at IS NOT NULL
           AND c.expires_at IS NOT NULL AND date(c.expires_at)>=date('now')
           AND NOT EXISTS (
             SELECT 1 FROM home_service_provider_checks n
              WHERE n.organization_id=c.organization_id AND n.provider_user_id=c.provider_user_id
                AND n.check_type=c.check_type AND n.scope_code=c.scope_code
                AND (COALESCE(n.checked_at,n.created_at)>COALESCE(c.checked_at,c.created_at)
                  OR (COALESCE(n.checked_at,n.created_at)=COALESCE(c.checked_at,c.created_at)
                    AND (n.created_at>c.created_at OR (n.created_at=c.created_at AND n.id>c.id))))
           )
      )
      AND EXISTS (
        SELECT 1 FROM home_service_provider_checks c
         WHERE c.organization_id=NEW.organization_id AND c.provider_user_id=NEW.provider_user_id
           AND c.check_type='INSURANCE' AND c.scope_code='*'
           AND c.outcome='PASS' AND c.checked_at IS NOT NULL
           AND c.expires_at IS NOT NULL AND date(c.expires_at)>=date('now')
           AND NOT EXISTS (
             SELECT 1 FROM home_service_provider_checks n
              WHERE n.organization_id=c.organization_id AND n.provider_user_id=c.provider_user_id
                AND n.check_type=c.check_type AND n.scope_code=c.scope_code
                AND (COALESCE(n.checked_at,n.created_at)>COALESCE(c.checked_at,c.created_at)
                  OR (COALESCE(n.checked_at,n.created_at)=COALESCE(c.checked_at,c.created_at)
                    AND (n.created_at>c.created_at OR (n.created_at=c.created_at AND n.id>c.id))))
           )
      )
      AND EXISTS (
        SELECT 1 FROM home_service_provider_checks c
         WHERE c.organization_id=NEW.organization_id AND c.provider_user_id=NEW.provider_user_id
           AND c.check_type='IDENTITY' AND c.scope_code='*'
           AND c.outcome='PASS' AND c.checked_at IS NOT NULL
           AND c.expires_at IS NOT NULL AND date(c.expires_at)>=date('now')
           AND NOT EXISTS (
             SELECT 1 FROM home_service_provider_checks n
              WHERE n.organization_id=c.organization_id AND n.provider_user_id=c.provider_user_id
                AND n.check_type=c.check_type AND n.scope_code=c.scope_code
                AND (COALESCE(n.checked_at,n.created_at)>COALESCE(c.checked_at,c.created_at)
                  OR (COALESCE(n.checked_at,n.created_at)=COALESCE(c.checked_at,c.created_at)
                    AND (n.created_at>c.created_at OR (n.created_at=c.created_at AND n.id>c.id))))
           )
      )
      AND EXISTS (
        SELECT 1 FROM home_service_provider_checks c
         WHERE c.organization_id=NEW.organization_id AND c.provider_user_id=NEW.provider_user_id
           AND c.check_type='RIGHT_TO_WORK' AND c.scope_code='*'
           AND c.outcome IN ('PASS','NOT_APPLICABLE') AND c.checked_at IS NOT NULL
           AND c.expires_at IS NOT NULL AND date(c.expires_at)>=date('now')
           AND NOT EXISTS (
             SELECT 1 FROM home_service_provider_checks n
              WHERE n.organization_id=c.organization_id AND n.provider_user_id=c.provider_user_id
                AND n.check_type=c.check_type AND n.scope_code=c.scope_code
                AND (COALESCE(n.checked_at,n.created_at)>COALESCE(c.checked_at,c.created_at)
                  OR (COALESCE(n.checked_at,n.created_at)=COALESCE(c.checked_at,c.created_at)
                    AND (n.created_at>c.created_at OR (n.created_at=c.created_at AND n.id>c.id))))
           )
      )
 )
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_PROVIDER_NOT_ELIGIBLE_OR_SAFETY_NOT_CLEARED');
END;

CREATE TABLE IF NOT EXISTS home_service_visits (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  assignment_id TEXT NOT NULL,
  scheduled_start_at TEXT NOT NULL,
  scheduled_end_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'SCHEDULED'
    CHECK (status IN ('SCHEDULED','PROVIDER_ON_SITE','IN_PROGRESS','COMPLETED','CANCELLED','NO_SHOW')),
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, request_id)
    REFERENCES home_service_requests(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, assignment_id)
    REFERENCES home_service_assignments(organization_id, id) ON DELETE RESTRICT,
  CHECK (scheduled_end_at > scheduled_start_at)
);

CREATE INDEX IF NOT EXISTS idx_home_service_visits_schedule
  ON home_service_visits(organization_id, status, scheduled_start_at);

CREATE TRIGGER IF NOT EXISTS trg_home_service_visit_assignment
BEFORE INSERT ON home_service_visits
WHEN NOT EXISTS (
  SELECT 1 FROM home_service_assignments a
   WHERE a.organization_id=NEW.organization_id AND a.id=NEW.assignment_id
     AND a.request_id=NEW.request_id AND a.status='ACCEPTED'
)
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_VISIT_REQUIRES_ACCEPTED_ASSIGNMENT');
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_visit_no_provider_overlap
BEFORE INSERT ON home_service_visits
WHEN EXISTS (
  SELECT 1 FROM home_service_visits v
  JOIN home_service_assignments a
    ON a.organization_id=v.organization_id AND a.id=v.assignment_id
  JOIN home_service_assignments incoming
    ON incoming.organization_id=NEW.organization_id AND incoming.id=NEW.assignment_id
  WHERE v.organization_id=NEW.organization_id
    AND a.provider_user_id=incoming.provider_user_id
    AND v.status NOT IN ('CANCELLED','NO_SHOW','COMPLETED')
    AND v.scheduled_start_at<NEW.scheduled_end_at
    AND v.scheduled_end_at>NEW.scheduled_start_at
)
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_PROVIDER_SCHEDULE_OVERLAP');
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_visit_status_transitions
BEFORE UPDATE OF status ON home_service_visits
WHEN NOT (
  (OLD.status='SCHEDULED' AND NEW.status IN ('PROVIDER_ON_SITE','CANCELLED','NO_SHOW')) OR
  (OLD.status='PROVIDER_ON_SITE' AND NEW.status IN ('IN_PROGRESS','CANCELLED','NO_SHOW')) OR
  (OLD.status='IN_PROGRESS' AND NEW.status='COMPLETED')
)
BEGIN
  SELECT RAISE(ABORT, 'INVALID_HOME_SERVICE_VISIT_STATUS_TRANSITION');
END;

CREATE TABLE IF NOT EXISTS home_service_evidence (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  visit_id TEXT NOT NULL,
  submitted_by_user_id TEXT NOT NULL,
  evidence_type TEXT NOT NULL
    CHECK (evidence_type IN ('BEFORE','AFTER','CLIENT_CONFIRMATION','PROVIDER_NOTE','OTHER')),
  object_key TEXT NOT NULL,
  consent_recorded_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id, request_id)
    REFERENCES home_service_requests(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, visit_id)
    REFERENCES home_service_visits(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, submitted_by_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_home_service_evidence_visit
  ON home_service_evidence(organization_id, visit_id, created_at);

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_active_actor
BEFORE INSERT ON home_service_evidence
WHEN NOT EXISTS (
  SELECT 1 FROM organization_memberships m
   WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.submitted_by_user_id
     AND m.status='active'
)
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_EVIDENCE_ACTIVE_MEMBERSHIP_REQUIRED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_type_actor
BEFORE INSERT ON home_service_evidence
WHEN (NEW.evidence_type='CLIENT_CONFIRMATION' AND NOT EXISTS (
  SELECT 1 FROM organization_memberships m
   WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.submitted_by_user_id
     AND m.status='active' AND m.role='CLIENT'
)) OR (NEW.evidence_type='PROVIDER_NOTE' AND NOT EXISTS (
  SELECT 1 FROM organization_memberships m
   WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.submitted_by_user_id
     AND m.status='active' AND m.role='PROVIDER'
))
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_EVIDENCE_TYPE_ACTOR_MISMATCH'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_no_update
BEFORE UPDATE ON home_service_evidence
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_EVIDENCE_APPEND_ONLY'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_no_delete
BEFORE DELETE ON home_service_evidence
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_EVIDENCE_APPEND_ONLY'); END;

CREATE TABLE IF NOT EXISTS home_service_disputes (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  opened_by_user_id TEXT NOT NULL,
  category TEXT NOT NULL
    CHECK (category IN ('QUALITY','SAFETY','NO_SHOW','DAMAGE','BILLING','OTHER')),
  description_object_key TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN','INVESTIGATING','RESOLVED','CLOSED')),
  resolution_object_key TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, request_id)
    REFERENCES home_service_requests(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, opened_by_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_home_service_disputes_status
  ON home_service_disputes(organization_id, status, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_home_service_dispute_open_request
  ON home_service_disputes(organization_id, request_id)
  WHERE status IN ('OPEN','INVESTIGATING');

CREATE TRIGGER IF NOT EXISTS trg_home_service_dispute_status_transitions
BEFORE UPDATE OF status ON home_service_disputes
WHEN NOT (
  (OLD.status='OPEN' AND NEW.status='INVESTIGATING') OR
  (OLD.status='INVESTIGATING' AND NEW.status='RESOLVED') OR
  (OLD.status='RESOLVED' AND NEW.status='CLOSED')
)
BEGIN
  SELECT RAISE(ABORT, 'INVALID_HOME_SERVICE_DISPUTE_STATUS_TRANSITION');
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_dispute_active_actor
BEFORE INSERT ON home_service_disputes
WHEN NOT EXISTS (
  SELECT 1 FROM organization_memberships m
   WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.opened_by_user_id
     AND m.status='active'
)
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_DISPUTE_ACTIVE_MEMBERSHIP_REQUIRED'); END;

CREATE TABLE IF NOT EXISTS home_service_recurring_plans (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  client_user_id TEXT NOT NULL,
  service_code TEXT NOT NULL,
  address_object_key TEXT NOT NULL,
  cadence TEXT NOT NULL CHECK (cadence IN ('WEEKLY','BIWEEKLY','MONTHLY')),
  next_occurrence_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAUSED','CANCELLED')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, client_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_home_service_recurring_due
  ON home_service_recurring_plans(organization_id, status, next_occurrence_at);

CREATE TRIGGER IF NOT EXISTS trg_home_service_request_client_role
BEFORE INSERT ON home_service_requests
WHEN NOT EXISTS (
  SELECT 1 FROM organization_memberships m
   WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.client_user_id
     AND m.status='active' AND m.role='CLIENT'
)
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_CLIENT_MEMBERSHIP_REQUIRED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_recurring_client_role
BEFORE INSERT ON home_service_recurring_plans
WHEN NOT EXISTS (
  SELECT 1 FROM organization_memberships m
   WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.client_user_id
     AND m.status='active' AND m.role='CLIENT'
)
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_CLIENT_MEMBERSHIP_REQUIRED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_safety_review
BEFORE UPDATE OF safety_review_status ON home_service_requests
WHEN NEW.safety_review_status <> OLD.safety_review_status AND (
  OLD.safety_review_status <> 'PENDING'
  OR NEW.safety_review_status NOT IN ('CLEARED','ESCALATED')
  OR NEW.safety_reviewed_by_user_id IS NULL
  OR NOT EXISTS (
    SELECT 1 FROM organization_memberships m
     WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.safety_reviewed_by_user_id
       AND m.status='active' AND m.role IN ('OWNER','MANAGER')
  )
)
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_SAFETY_REVIEW_REQUIRES_ACTIVE_MANAGER'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_request_initial_state
BEFORE INSERT ON home_service_requests
WHEN NEW.status <> 'SUBMITTED' OR NEW.safety_review_status <> 'PENDING' OR NEW.safety_reviewed_by_user_id IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_REQUEST_MUST_START_SUBMITTED_PENDING_REVIEW'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_request_no_delete
BEFORE DELETE ON home_service_requests
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_REQUESTS_ARE_RETAINED'); END;

CREATE TABLE IF NOT EXISTS home_service_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  actor_user_id TEXT,
  event_type TEXT NOT NULL CHECK (length(trim(event_type)) BETWEEN 2 AND 80),
  evidence_hash TEXT CHECK (evidence_hash IS NULL OR length(evidence_hash)=64),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id, request_id)
    REFERENCES home_service_requests(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, actor_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_home_service_events_request
  ON home_service_events(organization_id, request_id, created_at);

CREATE TRIGGER IF NOT EXISTS trg_home_service_event_active_actor
BEFORE INSERT ON home_service_events
WHEN NEW.actor_user_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM organization_memberships m
   WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.actor_user_id
     AND m.status='active'
)
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_EVENT_ACTIVE_MEMBERSHIP_REQUIRED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_events_no_update
BEFORE UPDATE ON home_service_events
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_EVENTS_APPEND_ONLY'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_events_no_delete
BEFORE DELETE ON home_service_events
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_EVENTS_APPEND_ONLY'); END;

-- Audit events for sensitive transitions are emitted by SQLite in the same
-- transaction as the state change, so failed audit writes abort the operation.
CREATE TRIGGER IF NOT EXISTS trg_home_service_safety_review_audit
AFTER UPDATE OF safety_review_status ON home_service_requests
WHEN NEW.safety_review_status <> OLD.safety_review_status
BEGIN
  INSERT INTO home_service_events(id,organization_id,request_id,actor_user_id,event_type,metadata_json)
  VALUES(lower(hex(randomblob(16))),NEW.organization_id,NEW.id,NEW.safety_reviewed_by_user_id,
         'SAFETY_REVIEW_'||NEW.safety_review_status,json_object('outcome',NEW.safety_review_status));
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_quote_audit
AFTER UPDATE OF status ON home_service_quotes
WHEN NEW.status IN ('ISSUED','ACCEPTED')
BEGIN
  INSERT INTO home_service_events(id,organization_id,request_id,actor_user_id,event_type,metadata_json)
  VALUES(lower(hex(randomblob(16))),NEW.organization_id,NEW.request_id,
         CASE WHEN NEW.status='ACCEPTED' THEN NEW.accepted_by_user_id ELSE NEW.reviewed_by_user_id END,
         'QUOTE_'||NEW.status,
         json_object('quote_id',NEW.id,'version',NEW.version,'total_amount_minor',NEW.total_amount_minor,'currency',NEW.currency));
END;


-- Transaction guards: dependent state changes must be backed by the preceding
-- canonical transition. These triggers make a zero-row conditional UPDATE abort
-- the enclosing D1 batch instead of allowing a partial workflow to commit.
CREATE TRIGGER IF NOT EXISTS trg_home_service_request_transition_dependencies
BEFORE UPDATE OF status ON home_service_requests
WHEN
  (NEW.status='QUOTED' AND NOT EXISTS (
    SELECT 1 FROM home_service_quotes q
     WHERE q.organization_id=NEW.organization_id AND q.request_id=NEW.id AND q.status='ISSUED'
  ))
  OR (NEW.status='ACCEPTED' AND NOT EXISTS (
    SELECT 1 FROM home_service_quotes q
     WHERE q.organization_id=NEW.organization_id AND q.request_id=NEW.id
       AND q.status='ACCEPTED' AND q.accepted_by_user_id=NEW.client_user_id
  ))
  OR (NEW.status='SCHEDULED' AND NOT EXISTS (
    SELECT 1 FROM home_service_assignments a
     WHERE a.organization_id=NEW.organization_id AND a.request_id=NEW.id AND a.status='ACCEPTED'
  ))
  OR (NEW.status='IN_PROGRESS' AND NOT EXISTS (
    SELECT 1 FROM home_service_visits v
     WHERE v.organization_id=NEW.organization_id AND v.request_id=NEW.id AND v.status='IN_PROGRESS'
  ))
  OR (NEW.status='COMPLETED' AND NOT EXISTS (
    SELECT 1 FROM home_service_visits v
     WHERE v.organization_id=NEW.organization_id AND v.request_id=NEW.id AND v.status='COMPLETED'
  ))
  OR (NEW.status='CANCELLED' AND OLD.status='SCHEDULED' AND NOT EXISTS (
    SELECT 1 FROM home_service_visits v
    JOIN home_service_assignments a
      ON a.organization_id=v.organization_id AND a.id=v.assignment_id
     WHERE v.organization_id=NEW.organization_id AND v.request_id=NEW.id
       AND v.status IN ('CANCELLED','NO_SHOW') AND a.status='CANCELLED'
  ))
  OR (NEW.status='DISPUTED' AND NOT EXISTS (
    SELECT 1 FROM home_service_disputes d
     WHERE d.organization_id=NEW.organization_id AND d.request_id=NEW.id
       AND d.status IN ('OPEN','INVESTIGATING')
  ))
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_REQUEST_TRANSITION_DEPENDENCY_MISSING');
END;

-- A repeated batch must not create duplicate audit events for the same
-- entity/transition. A uniqueness failure rolls back every statement in D1.batch.
CREATE UNIQUE INDEX IF NOT EXISTS uq_home_service_event_quote_transition
  ON home_service_events(organization_id,event_type,json_extract(metadata_json,'$.quote_id'))
  WHERE event_type IN ('QUOTE_ISSUED','QUOTE_ACCEPTED')
    AND json_valid(metadata_json) AND json_type(metadata_json,'$.quote_id')='text';

CREATE UNIQUE INDEX IF NOT EXISTS uq_home_service_event_assignment_transition
  ON home_service_events(organization_id,event_type,json_extract(metadata_json,'$.assignment_id'))
  WHERE event_type IN ('PROVIDER_ASSIGNMENT_PROPOSED','PROVIDER_ASSIGNMENT_ACCEPTED','PROVIDER_ASSIGNMENT_DECLINED')
    AND json_valid(metadata_json) AND json_type(metadata_json,'$.assignment_id')='text';

CREATE UNIQUE INDEX IF NOT EXISTS uq_home_service_event_visit_transition
  ON home_service_events(organization_id,event_type,json_extract(metadata_json,'$.visit_id'))
  WHERE event_type IN ('VISIT_SCHEDULED','VISIT_PROVIDER_ON_SITE','VISIT_IN_PROGRESS','VISIT_COMPLETED','VISIT_CANCELLED','VISIT_NO_SHOW')
    AND json_valid(metadata_json) AND json_type(metadata_json,'$.visit_id')='text';

CREATE UNIQUE INDEX IF NOT EXISTS uq_home_service_event_visit_evidence
  ON home_service_events(organization_id,event_type,json_extract(metadata_json,'$.evidence_id'))
  WHERE event_type='VISIT_EVIDENCE_RECORDED'
    AND json_valid(metadata_json) AND json_type(metadata_json,'$.evidence_id')='text';

CREATE UNIQUE INDEX IF NOT EXISTS uq_home_service_event_dispute_transition
  ON home_service_events(organization_id,event_type,json_extract(metadata_json,'$.dispute_id'))
  WHERE event_type IN ('DISPUTE_OPENED','DISPUTE_INVESTIGATING','DISPUTE_RESOLVED','DISPUTE_CLOSED')
    AND json_valid(metadata_json) AND json_type(metadata_json,'$.dispute_id')='text';


-- Explicit route events are accepted only after their canonical state changes
-- are visible. If a conditional UPDATE affected zero rows, the event insert
-- aborts the same D1.batch and rolls back earlier writes.
CREATE TRIGGER IF NOT EXISTS trg_home_service_event_transition_state
BEFORE INSERT ON home_service_events
WHEN
  (NEW.event_type='PROVIDER_ASSIGNMENT_PROPOSED' AND NOT EXISTS (
    SELECT 1 FROM home_service_assignments a
    JOIN home_service_requests r ON r.organization_id=a.organization_id AND r.id=a.request_id
     WHERE a.organization_id=NEW.organization_id
       AND a.id=json_extract(NEW.metadata_json,'$.assignment_id')
       AND a.status='PROPOSED'
       AND r.status IN ('ACCEPTED','SCHEDULED','IN_PROGRESS','COMPLETED','CANCELLED','DISPUTED')
  ))
  OR (NEW.event_type='PROVIDER_ASSIGNMENT_ACCEPTED' AND NOT EXISTS (
    SELECT 1 FROM home_service_assignments a
    JOIN home_service_requests r ON r.organization_id=a.organization_id AND r.id=a.request_id
     WHERE a.organization_id=NEW.organization_id
       AND a.id=json_extract(NEW.metadata_json,'$.assignment_id')
       AND a.status='ACCEPTED'
       AND r.status IN ('SCHEDULED','IN_PROGRESS','COMPLETED','CANCELLED','DISPUTED')
  ))
  OR (NEW.event_type='PROVIDER_ASSIGNMENT_DECLINED' AND NOT EXISTS (
    SELECT 1 FROM home_service_assignments a
    JOIN home_service_requests r ON r.organization_id=a.organization_id AND r.id=a.request_id
     WHERE a.organization_id=NEW.organization_id
       AND a.id=json_extract(NEW.metadata_json,'$.assignment_id')
       AND a.status='DECLINED' AND r.status='ACCEPTED'
  ))
  OR (NEW.event_type='VISIT_SCHEDULED' AND NOT EXISTS (
    SELECT 1 FROM home_service_visits v
    JOIN home_service_requests r ON r.organization_id=v.organization_id AND r.id=v.request_id
     WHERE v.organization_id=NEW.organization_id
       AND v.id=json_extract(NEW.metadata_json,'$.visit_id')
       AND v.status='SCHEDULED' AND r.status='SCHEDULED'
  ))
  OR (NEW.event_type='VISIT_PROVIDER_ON_SITE' AND NOT EXISTS (
    SELECT 1 FROM home_service_visits v
    JOIN home_service_requests r ON r.organization_id=v.organization_id AND r.id=v.request_id
     WHERE v.organization_id=NEW.organization_id
       AND v.id=json_extract(NEW.metadata_json,'$.visit_id')
       AND v.status='PROVIDER_ON_SITE' AND r.status='SCHEDULED'
  ))
  OR (NEW.event_type='VISIT_IN_PROGRESS' AND NOT EXISTS (
    SELECT 1 FROM home_service_visits v
    JOIN home_service_requests r ON r.organization_id=v.organization_id AND r.id=v.request_id
     WHERE v.organization_id=NEW.organization_id
       AND v.id=json_extract(NEW.metadata_json,'$.visit_id')
       AND v.status='IN_PROGRESS' AND r.status='IN_PROGRESS'
  ))
  OR (NEW.event_type='VISIT_COMPLETED' AND NOT EXISTS (
    SELECT 1 FROM home_service_visits v
    JOIN home_service_requests r ON r.organization_id=v.organization_id AND r.id=v.request_id
     WHERE v.organization_id=NEW.organization_id
       AND v.id=json_extract(NEW.metadata_json,'$.visit_id')
       AND v.status='COMPLETED' AND r.status IN ('COMPLETED','DISPUTED')
  ))
  OR (NEW.event_type IN ('VISIT_CANCELLED','VISIT_NO_SHOW') AND NOT EXISTS (
    SELECT 1 FROM home_service_visits v
    JOIN home_service_assignments a
      ON a.organization_id=v.organization_id AND a.id=v.assignment_id
    JOIN home_service_requests r ON r.organization_id=v.organization_id AND r.id=v.request_id
     WHERE v.organization_id=NEW.organization_id
       AND v.id=json_extract(NEW.metadata_json,'$.visit_id')
       AND v.status=CASE NEW.event_type WHEN 'VISIT_CANCELLED' THEN 'CANCELLED' ELSE 'NO_SHOW' END
       AND a.status='CANCELLED' AND r.status='CANCELLED'
  ))
  OR (NEW.event_type='VISIT_EVIDENCE_RECORDED' AND NOT EXISTS (
    SELECT 1 FROM home_service_evidence e
     WHERE e.organization_id=NEW.organization_id
       AND e.id=json_extract(NEW.metadata_json,'$.evidence_id')
  ))
  OR (NEW.event_type='DISPUTE_OPENED' AND NOT EXISTS (
    SELECT 1 FROM home_service_disputes d
    JOIN home_service_requests r ON r.organization_id=d.organization_id AND r.id=d.request_id
     WHERE d.organization_id=NEW.organization_id
       AND d.id=json_extract(NEW.metadata_json,'$.dispute_id')
       AND d.status='OPEN' AND r.status='DISPUTED'
  ))
  OR (NEW.event_type IN ('DISPUTE_INVESTIGATING','DISPUTE_RESOLVED','DISPUTE_CLOSED') AND NOT EXISTS (
    SELECT 1 FROM home_service_disputes d
     WHERE d.organization_id=NEW.organization_id
       AND d.id=json_extract(NEW.metadata_json,'$.dispute_id')
       AND d.status=CASE NEW.event_type
         WHEN 'DISPUTE_INVESTIGATING' THEN 'INVESTIGATING'
         WHEN 'DISPUTE_RESOLVED' THEN 'RESOLVED'
         ELSE 'CLOSED' END
  ))
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_EVENT_WITHOUT_MATCHING_STATE_TRANSITION');
END;
