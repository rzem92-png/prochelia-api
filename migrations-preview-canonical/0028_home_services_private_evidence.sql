-- BELYBUZ HOME SERVICES — private evidence lifecycle foundation.
-- Metadata only: this migration does not create buckets, bindings, upload routes or scanner integrations.
-- Objects must remain private and quarantined until an independently verified scanner returns CLEAN.

CREATE TABLE IF NOT EXISTS home_service_evidence_intents (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  subject_type TEXT NOT NULL CHECK (subject_type IN ('VISIT','PROVIDER_CHECK','DISPUTE_DESCRIPTION','DISPUTE_RESOLUTION')),
  visit_id TEXT,
  provider_user_id TEXT,
  provider_check_type TEXT CHECK (provider_check_type IN ('SKILL','INSURANCE','IDENTITY','RIGHT_TO_WORK')),
  dispute_id TEXT,
  evidence_type TEXT NOT NULL CHECK (evidence_type IN (
    'BEFORE','AFTER','CLIENT_CONFIRMATION','PROVIDER_NOTE','OTHER',
    'SKILL','INSURANCE','IDENTITY','RIGHT_TO_WORK','DISPUTE_DESCRIPTION','DISPUTE_RESOLUTION'
  )),
  declared_mime TEXT NOT NULL CHECK (declared_mime IN ('image/jpeg','image/png','application/pdf')),
  max_bytes INTEGER NOT NULL CHECK (max_bytes BETWEEN 1 AND 10485760),
  expected_sha256 TEXT CHECK (expected_sha256 IS NULL OR (length(expected_sha256)=64 AND expected_sha256 NOT GLOB '*[^0-9a-f]*')),
  upload_token_hash TEXT NOT NULL UNIQUE CHECK (length(upload_token_hash)=43 AND upload_token_hash NOT GLOB '*[^A-Za-z0-9_-]*'),
  consent_required INTEGER NOT NULL DEFAULT 0 CHECK (consent_required IN (0,1)),
  consent_recorded_at TEXT,
  consent_recorded_by_user_id TEXT,
  status TEXT NOT NULL DEFAULT 'CREATED'
    CHECK (status IN ('CREATED','UPLOADED','SCANNING','VERIFIED','REJECTED','EXPIRED','CONSUMED')),
  expires_at TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  updated_by_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,request_id)
    REFERENCES home_service_requests(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,visit_id)
    REFERENCES home_service_visits(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,provider_user_id)
    REFERENCES organization_memberships(organization_id,user_id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,dispute_id)
    REFERENCES home_service_disputes(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,created_by_user_id)
    REFERENCES organization_memberships(organization_id,user_id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,updated_by_user_id)
    REFERENCES organization_memberships(organization_id,user_id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,consent_recorded_by_user_id)
    REFERENCES organization_memberships(organization_id,user_id) ON DELETE RESTRICT,
  CHECK (
    (subject_type='VISIT' AND visit_id IS NOT NULL AND provider_user_id IS NULL AND provider_check_type IS NULL AND dispute_id IS NULL
      AND evidence_type IN ('BEFORE','AFTER','CLIENT_CONFIRMATION','PROVIDER_NOTE','OTHER')) OR
    (subject_type='PROVIDER_CHECK' AND visit_id IS NULL AND provider_user_id IS NOT NULL AND provider_check_type IS NOT NULL AND dispute_id IS NULL
      AND evidence_type=provider_check_type) OR
    (subject_type IN ('DISPUTE_DESCRIPTION','DISPUTE_RESOLUTION') AND visit_id IS NULL AND provider_user_id IS NULL AND provider_check_type IS NULL AND dispute_id IS NOT NULL
      AND evidence_type=CASE subject_type WHEN 'DISPUTE_DESCRIPTION' THEN 'DISPUTE_DESCRIPTION' ELSE 'DISPUTE_RESOLUTION' END)
  ),
  CHECK ((consent_required=0 AND consent_recorded_at IS NULL AND consent_recorded_by_user_id IS NULL)
      OR (consent_required=1 AND ((consent_recorded_at IS NULL AND consent_recorded_by_user_id IS NULL)
          OR (consent_recorded_at IS NOT NULL AND consent_recorded_by_user_id IS NOT NULL)))),
  CHECK (subject_type<>'VISIT' OR evidence_type NOT IN ('BEFORE','AFTER','CLIENT_CONFIRMATION') OR consent_required=1)
);

CREATE INDEX IF NOT EXISTS idx_home_service_evidence_intents_tenant_status
  ON home_service_evidence_intents(organization_id,status,expires_at);
CREATE INDEX IF NOT EXISTS idx_home_service_evidence_intents_request
  ON home_service_evidence_intents(organization_id,request_id,created_at);

CREATE TABLE IF NOT EXISTS home_service_evidence_objects (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  intent_id TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE CHECK (object_key LIKE 'quarantine/' || organization_id || '/' || intent_id || '/%'),
  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 10485760),
  declared_mime TEXT NOT NULL CHECK (declared_mime IN ('image/jpeg','image/png','application/pdf')),
  detected_mime TEXT,
  sha256 TEXT CHECK (sha256 IS NULL OR (length(sha256)=64 AND sha256 NOT GLOB '*[^0-9a-f]*')),
  etag TEXT,
  scan_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (scan_status IN ('PENDING','CLEAN','MALICIOUS','ERROR')),
  scanner_name TEXT,
  scanner_version TEXT,
  scanner_engine_version TEXT,
  scanner_signature_version TEXT,
  scanner_signature_updated_at TEXT,
  scanner_attestation_sha256 TEXT CHECK (scanner_attestation_sha256 IS NULL OR (length(scanner_attestation_sha256)=64 AND scanner_attestation_sha256 NOT GLOB '*[^0-9a-f]*')),
  scanned_at TEXT,
  status TEXT NOT NULL DEFAULT 'QUARANTINED' CHECK (status IN ('QUARANTINED','SCANNING','VERIFIED','REJECTED','DELETED')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id,id),
  UNIQUE (organization_id,intent_id),
  FOREIGN KEY (organization_id,intent_id)
    REFERENCES home_service_evidence_intents(organization_id,id) ON DELETE RESTRICT,
  CHECK (status<>'VERIFIED' OR (
    scan_status='CLEAN' AND scanned_at IS NOT NULL AND scanner_name IS NOT NULL
    AND scanner_version IS NOT NULL AND scanner_engine_version IS NOT NULL
    AND scanner_signature_version IS NOT NULL AND scanner_signature_updated_at IS NOT NULL
    AND scanner_attestation_sha256 IS NOT NULL
    AND sha256 IS NOT NULL AND detected_mime=declared_mime
  ))
);

CREATE INDEX IF NOT EXISTS idx_home_service_evidence_objects_tenant_status
  ON home_service_evidence_objects(organization_id,status,created_at);

CREATE TABLE IF NOT EXISTS home_service_evidence_audit_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  intent_id TEXT NOT NULL,
  object_id TEXT,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('HUMAN','SYSTEM')),
  actor_user_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'INTENT_CREATED','CONSENT_RECORDED','INTENT_STATE_CHANGED','OBJECT_QUARANTINED',
    'SCAN_STARTED','SCAN_CLEAN','SCAN_REJECTED','OBJECT_DELETED','INTENT_CONSUMED'
  )),
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id,intent_id)
    REFERENCES home_service_evidence_intents(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,object_id)
    REFERENCES home_service_evidence_objects(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,actor_user_id)
    REFERENCES organization_memberships(organization_id,user_id) ON DELETE RESTRICT,
  CHECK ((actor_type='HUMAN' AND actor_user_id IS NOT NULL) OR (actor_type='SYSTEM' AND actor_user_id IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_home_service_evidence_audit_timeline
  ON home_service_evidence_audit_events(organization_id,intent_id,created_at);

CREATE TRIGGER IF NOT EXISTS trg_home_service_provider_check_pass_requires_verified_evidence
BEFORE INSERT ON home_service_provider_checks
WHEN NEW.outcome='PASS' AND NOT EXISTS (
  SELECT 1
    FROM home_service_evidence_objects o
    JOIN home_service_evidence_intents i
      ON i.organization_id=o.organization_id AND i.id=o.intent_id
    JOIN home_service_requests r
      ON r.organization_id=i.organization_id AND r.id=i.request_id
   WHERE o.organization_id=NEW.organization_id
     AND o.object_key=NEW.evidence_object_key
     AND o.status='VERIFIED' AND o.scan_status='CLEAN'
     AND i.status='VERIFIED' AND i.subject_type='PROVIDER_CHECK'
     AND i.provider_user_id=NEW.provider_user_id
     AND i.provider_check_type=NEW.check_type
     AND i.evidence_type=NEW.check_type
     AND ((NEW.check_type='SKILL' AND NEW.scope_code=r.service_code)
       OR (NEW.check_type<>'SKILL' AND NEW.scope_code='*'))
)
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_PROVIDER_CHECK_REQUIRES_VERIFIED_EVIDENCE'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_provider_check_consume_verified_evidence
AFTER INSERT ON home_service_provider_checks
WHEN NEW.outcome='PASS'
BEGIN
  UPDATE home_service_evidence_intents
     SET status='CONSUMED',updated_by_user_id=NULL,updated_at=CURRENT_TIMESTAMP
   WHERE organization_id=NEW.organization_id
     AND id=(
       SELECT i.id
         FROM home_service_evidence_objects o
         JOIN home_service_evidence_intents i
           ON i.organization_id=o.organization_id AND i.id=o.intent_id
        WHERE o.organization_id=NEW.organization_id
          AND o.object_key=NEW.evidence_object_key
          AND o.status='VERIFIED' AND o.scan_status='CLEAN'
          AND i.status='VERIFIED' AND i.subject_type='PROVIDER_CHECK'
          AND i.provider_user_id=NEW.provider_user_id
          AND i.provider_check_type=NEW.check_type
        LIMIT 1
     );
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_intent_creator
BEFORE INSERT ON home_service_evidence_intents
WHEN NOT EXISTS (
  SELECT 1 FROM organization_memberships m
   WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.created_by_user_id AND m.status='active'
)
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_ACTIVE_CREATOR_REQUIRED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_intent_initial_state
BEFORE INSERT ON home_service_evidence_intents
WHEN NEW.status<>'CREATED'
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_INTENT_MUST_START_CREATED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_intent_resource_binding
BEFORE INSERT ON home_service_evidence_intents
WHEN
  (NEW.subject_type='VISIT' AND NOT EXISTS (
    SELECT 1 FROM home_service_visits v
     WHERE v.organization_id=NEW.organization_id AND v.id=NEW.visit_id
       AND v.request_id=NEW.request_id
  )) OR
  (NEW.subject_type='PROVIDER_CHECK' AND (
    NOT EXISTS (
      SELECT 1 FROM organization_memberships p
       WHERE p.organization_id=NEW.organization_id AND p.user_id=NEW.provider_user_id
         AND p.role='PROVIDER' AND p.status='active'
    ) OR NOT EXISTS (
      SELECT 1 FROM home_service_requests r
       WHERE r.organization_id=NEW.organization_id AND r.id=NEW.request_id
         AND ((NEW.provider_check_type='SKILL' AND NEW.evidence_type='SKILL')
           OR (NEW.provider_check_type<>'SKILL' AND NEW.evidence_type=NEW.provider_check_type))
    )
  )) OR
  (NEW.subject_type IN ('DISPUTE_DESCRIPTION','DISPUTE_RESOLUTION') AND NOT EXISTS (
    SELECT 1 FROM home_service_disputes d
     WHERE d.organization_id=NEW.organization_id AND d.id=NEW.dispute_id
       AND d.request_id=NEW.request_id
  ))
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_RESOURCE_REQUEST_MISMATCH'); END;

-- Consent for a request's evidence must be recorded by the client who owns that request.
-- An arbitrary active manager/provider must not be able to manufacture client consent.
CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_consent_client_owner
BEFORE UPDATE OF consent_recorded_at,consent_recorded_by_user_id ON home_service_evidence_intents
WHEN OLD.consent_recorded_at IS NULL AND NEW.consent_recorded_at IS NOT NULL
 AND NOT EXISTS (
   SELECT 1 FROM home_service_requests r
   JOIN organization_memberships m
     ON m.organization_id=r.organization_id AND m.user_id=NEW.consent_recorded_by_user_id
   WHERE r.organization_id=NEW.organization_id AND r.id=NEW.request_id
     AND r.client_user_id=NEW.consent_recorded_by_user_id
     AND m.role='CLIENT' AND m.status='active'
 )
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_CLIENT_CONSENT_REQUIRED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_consent_immutable
BEFORE UPDATE ON home_service_evidence_intents
WHEN OLD.consent_recorded_at IS NOT NULL AND (
  NEW.consent_recorded_at IS NOT OLD.consent_recorded_at
  OR NEW.consent_recorded_by_user_id IS NOT OLD.consent_recorded_by_user_id
)
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_CONSENT_IMMUTABLE'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_intent_transitions
BEFORE UPDATE OF status ON home_service_evidence_intents
WHEN NOT (
  (OLD.status='CREATED' AND NEW.status IN ('UPLOADED','EXPIRED','REJECTED')) OR
  (OLD.status='UPLOADED' AND NEW.status IN ('SCANNING','EXPIRED','REJECTED')) OR
  (OLD.status='SCANNING' AND NEW.status IN ('VERIFIED','EXPIRED','REJECTED')) OR
  (OLD.status='VERIFIED' AND NEW.status IN ('CONSUMED','REJECTED'))
)
BEGIN SELECT RAISE(ABORT,'INVALID_HOME_SERVICE_EVIDENCE_INTENT_TRANSITION'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_intent_immutable_fields
BEFORE UPDATE ON home_service_evidence_intents
WHEN NEW.id<>OLD.id OR NEW.organization_id<>OLD.organization_id OR NEW.request_id<>OLD.request_id
  OR NEW.subject_type<>OLD.subject_type OR COALESCE(NEW.visit_id,'')<>COALESCE(OLD.visit_id,'')
  OR COALESCE(NEW.provider_user_id,'')<>COALESCE(OLD.provider_user_id,'')
  OR COALESCE(NEW.provider_check_type,'')<>COALESCE(OLD.provider_check_type,'')
  OR COALESCE(NEW.dispute_id,'')<>COALESCE(OLD.dispute_id,'')
  OR NEW.evidence_type<>OLD.evidence_type OR NEW.declared_mime<>OLD.declared_mime
  OR NEW.max_bytes<>OLD.max_bytes OR COALESCE(NEW.expected_sha256,'')<>COALESCE(OLD.expected_sha256,'')
  OR NEW.upload_token_hash<>OLD.upload_token_hash OR NEW.consent_required<>OLD.consent_required
  OR NEW.expires_at<>OLD.expires_at OR NEW.created_by_user_id<>OLD.created_by_user_id
  OR NEW.created_at<>OLD.created_at
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_INTENT_IMMUTABLE_FIELDS'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_intent_verification_guard
BEFORE UPDATE OF status ON home_service_evidence_intents
WHEN NEW.status='VERIFIED' AND (
  NOT EXISTS (
    SELECT 1 FROM home_service_evidence_objects o
     WHERE o.organization_id=NEW.organization_id AND o.intent_id=NEW.id
       AND o.status='VERIFIED' AND o.scan_status='CLEAN'
  ) OR (NEW.consent_required=1 AND (
    NEW.consent_recorded_at IS NULL OR NEW.consent_recorded_by_user_id IS NULL
  ))
)
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_VERIFICATION_REQUIREMENTS_MISSING'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_intent_expiry_guard
BEFORE UPDATE OF status ON home_service_evidence_intents
WHEN NEW.status IN ('UPLOADED','SCANNING','VERIFIED') AND julianday(NEW.expires_at)<=julianday('now')
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_INTENT_EXPIRED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_object_intent_guard
BEFORE INSERT ON home_service_evidence_objects
WHEN NOT EXISTS (
  SELECT 1 FROM home_service_evidence_intents i
   WHERE i.organization_id=NEW.organization_id AND i.id=NEW.intent_id
     AND i.status='CREATED' AND julianday(i.expires_at)>julianday('now')
     AND NEW.byte_size<=i.max_bytes AND NEW.declared_mime=i.declared_mime
)
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_INTENT_INVALID_OR_EXPIRED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_object_expiry_guard
BEFORE UPDATE OF status ON home_service_evidence_objects
WHEN NEW.status IN ('SCANNING','VERIFIED') AND NOT EXISTS (
  SELECT 1 FROM home_service_evidence_intents i
   WHERE i.organization_id=NEW.organization_id AND i.id=NEW.intent_id
     AND julianday(i.expires_at)>julianday('now')
)
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_INTENT_EXPIRED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_object_initial_state
BEFORE INSERT ON home_service_evidence_objects
WHEN NEW.status<>'QUARANTINED' OR NEW.scan_status<>'PENDING'
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_OBJECT_MUST_START_QUARANTINED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_object_transitions
BEFORE UPDATE OF status ON home_service_evidence_objects
WHEN NOT (
  (OLD.status='QUARANTINED' AND NEW.status IN ('SCANNING','REJECTED','DELETED')) OR
  (OLD.status='SCANNING' AND NEW.status IN ('VERIFIED','REJECTED','DELETED')) OR
  (OLD.status='VERIFIED' AND NEW.status='DELETED') OR
  (OLD.status='REJECTED' AND NEW.status='DELETED')
)
BEGIN SELECT RAISE(ABORT,'INVALID_HOME_SERVICE_EVIDENCE_OBJECT_TRANSITION'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_object_scan_order
BEFORE UPDATE OF status ON home_service_evidence_objects
WHEN
  (NEW.status='SCANNING' AND NOT EXISTS (
    SELECT 1 FROM home_service_evidence_intents i
     WHERE i.organization_id=NEW.organization_id AND i.id=NEW.intent_id
       AND i.status IN ('UPLOADED','SCANNING')
  )) OR
  (NEW.status='VERIFIED' AND NOT EXISTS (
    SELECT 1 FROM home_service_evidence_intents i
     WHERE i.organization_id=NEW.organization_id AND i.id=NEW.intent_id
       AND i.status='SCANNING' AND julianday(i.expires_at)>julianday('now')
  ))
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_SCAN_ORDER_INVALID'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_object_immutable_fields
BEFORE UPDATE ON home_service_evidence_objects
WHEN NEW.id<>OLD.id OR NEW.organization_id<>OLD.organization_id OR NEW.intent_id<>OLD.intent_id
  OR NEW.object_key<>OLD.object_key OR NEW.byte_size<>OLD.byte_size
  OR NEW.declared_mime<>OLD.declared_mime OR NEW.created_at<>OLD.created_at
  OR (OLD.etag IS NOT NULL AND COALESCE(NEW.etag,'')<>OLD.etag)
  OR (OLD.detected_mime IS NOT NULL AND COALESCE(NEW.detected_mime,'')<>OLD.detected_mime)
  OR (OLD.sha256 IS NOT NULL AND COALESCE(NEW.sha256,'')<>OLD.sha256)
  OR (OLD.scan_status<>'PENDING' AND NEW.scan_status<>OLD.scan_status)
  OR (OLD.scanner_name IS NOT NULL AND COALESCE(NEW.scanner_name,'')<>OLD.scanner_name)
  OR (OLD.scanner_version IS NOT NULL AND COALESCE(NEW.scanner_version,'')<>OLD.scanner_version)
  OR (OLD.scanner_engine_version IS NOT NULL AND COALESCE(NEW.scanner_engine_version,'')<>OLD.scanner_engine_version)
  OR (OLD.scanner_signature_version IS NOT NULL AND COALESCE(NEW.scanner_signature_version,'')<>OLD.scanner_signature_version)
  OR (OLD.scanner_signature_updated_at IS NOT NULL AND COALESCE(NEW.scanner_signature_updated_at,'')<>OLD.scanner_signature_updated_at)
  OR (OLD.scanner_attestation_sha256 IS NOT NULL AND COALESCE(NEW.scanner_attestation_sha256,'')<>OLD.scanner_attestation_sha256)
  OR (OLD.scanned_at IS NOT NULL AND COALESCE(NEW.scanned_at,'')<>OLD.scanned_at)
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_OBJECT_IMMUTABLE_FIELDS'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_object_scanner_attestation_guard
BEFORE UPDATE OF scanner_name,scanner_version,scanner_engine_version,scanner_signature_version,
  scanner_attestation_sha256,scanned_at,detected_mime,sha256,scan_status ON home_service_evidence_objects
WHEN NOT (
  OLD.status='SCANNING' AND (
    (NEW.status='VERIFIED' AND NEW.scan_status='CLEAN') OR
    (NEW.status='REJECTED' AND NEW.scan_status IN ('MALICIOUS','ERROR'))
  )
  AND NEW.scanned_at IS NOT NULL AND julianday(NEW.scanned_at) IS NOT NULL
  AND length(trim(COALESCE(NEW.scanner_name,'')))>0
  AND length(trim(COALESCE(NEW.scanner_version,'')))>0
  AND length(trim(COALESCE(NEW.scanner_engine_version,'')))>0
  AND length(trim(COALESCE(NEW.scanner_signature_version,'')))>0
  AND julianday(NEW.scanner_signature_updated_at) IS NOT NULL
  AND julianday(NEW.scanner_signature_updated_at)>=julianday('now','-24 hours')
  AND julianday(NEW.scanner_signature_updated_at)<=julianday('now','+1 minute')
  AND length(COALESCE(NEW.scanner_attestation_sha256,''))=64
  AND NEW.scanner_attestation_sha256 NOT GLOB '*[^0-9a-f]*'
  AND length(COALESCE(NEW.sha256,''))=64
  AND NEW.sha256 NOT GLOB '*[^0-9a-f]*'
  AND NEW.detected_mime IS NOT NULL
)
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_SCANNER_ATTESTATION_REQUIRED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_intent_upload_guard
BEFORE UPDATE OF status ON home_service_evidence_intents
WHEN (NEW.status='UPLOADED' AND NOT EXISTS (
  SELECT 1 FROM home_service_evidence_objects o
   WHERE o.organization_id=NEW.organization_id AND o.intent_id=NEW.id AND o.status='QUARANTINED'
)) OR (NEW.status='SCANNING' AND NOT EXISTS (
  SELECT 1 FROM home_service_evidence_objects o
   WHERE o.organization_id=NEW.organization_id AND o.intent_id=NEW.id AND o.status='SCANNING'
))
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_OBJECT_STATE_REQUIRED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_object_verification_guard
BEFORE UPDATE OF status ON home_service_evidence_objects
WHEN NEW.status='VERIFIED' AND (
  NEW.scan_status<>'CLEAN' OR NEW.scanned_at IS NULL OR NEW.scanner_name IS NULL
  OR NEW.scanner_version IS NULL OR NEW.scanner_engine_version IS NULL
  OR NEW.scanner_signature_version IS NULL OR NEW.scanner_signature_updated_at IS NULL
  OR julianday(NEW.scanner_signature_updated_at) IS NULL OR NEW.scanner_attestation_sha256 IS NULL
  OR NEW.sha256 IS NULL OR NEW.detected_mime IS NULL
  OR NEW.detected_mime<>NEW.declared_mime OR NEW.byte_size<1
  OR EXISTS (
    SELECT 1 FROM home_service_evidence_intents i
     WHERE i.organization_id=NEW.organization_id AND i.id=NEW.intent_id
       AND i.expected_sha256 IS NOT NULL AND i.expected_sha256<>NEW.sha256
  )
)
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_OBJECT_NOT_CLEAN_OR_CHECKSUM_MISMATCH'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_intent_audit_insert
AFTER INSERT ON home_service_evidence_intents
BEGIN
  INSERT INTO home_service_evidence_audit_events
    (id,organization_id,intent_id,actor_type,actor_user_id,event_type,metadata_json)
  VALUES (lower(hex(randomblob(16))),NEW.organization_id,NEW.id,'HUMAN',NEW.created_by_user_id,'INTENT_CREATED',
    json_object('subject_type',NEW.subject_type,'evidence_type',NEW.evidence_type,'consent_required',NEW.consent_required));
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_intent_audit_status
AFTER UPDATE OF status ON home_service_evidence_intents
WHEN NEW.status<>OLD.status
BEGIN
  INSERT INTO home_service_evidence_audit_events
    (id,organization_id,intent_id,actor_type,actor_user_id,event_type,metadata_json)
  VALUES (
    lower(hex(randomblob(16))),NEW.organization_id,NEW.id,
    CASE WHEN NEW.updated_by_user_id IS NULL THEN 'SYSTEM' ELSE 'HUMAN' END,
    NEW.updated_by_user_id,
    CASE WHEN OLD.status='VERIFIED' AND NEW.status='CONSUMED' THEN 'INTENT_CONSUMED' ELSE 'INTENT_STATE_CHANGED' END,
    json_object('from',OLD.status,'to',NEW.status)
  );
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_intent_audit_consent
AFTER UPDATE OF consent_recorded_at ON home_service_evidence_intents
WHEN OLD.consent_recorded_at IS NULL AND NEW.consent_recorded_at IS NOT NULL
BEGIN
  INSERT INTO home_service_evidence_audit_events
    (id,organization_id,intent_id,actor_type,actor_user_id,event_type,metadata_json)
  VALUES (
    lower(hex(randomblob(16))),NEW.organization_id,NEW.id,'HUMAN',NEW.consent_recorded_by_user_id,
    'CONSENT_RECORDED',json_object('consent_recorded_at',NEW.consent_recorded_at)
  );
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_object_audit_insert
AFTER INSERT ON home_service_evidence_objects
BEGIN
  INSERT INTO home_service_evidence_audit_events
    (id,organization_id,intent_id,object_id,actor_type,event_type,metadata_json)
  VALUES (lower(hex(randomblob(16))),NEW.organization_id,NEW.intent_id,NEW.id,'SYSTEM','OBJECT_QUARANTINED',
    json_object('byte_size',NEW.byte_size,'declared_mime',NEW.declared_mime));
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_object_audit_update
AFTER UPDATE OF status,scan_status ON home_service_evidence_objects
BEGIN
  INSERT INTO home_service_evidence_audit_events
    (id,organization_id,intent_id,object_id,actor_type,event_type,metadata_json)
  VALUES (
    lower(hex(randomblob(16))),NEW.organization_id,NEW.intent_id,NEW.id,'SYSTEM',
    CASE
      WHEN NEW.status='SCANNING' THEN 'SCAN_STARTED'
      WHEN NEW.status='VERIFIED' AND NEW.scan_status='CLEAN' THEN 'SCAN_CLEAN'
      WHEN NEW.status='REJECTED' OR NEW.scan_status IN ('MALICIOUS','ERROR') THEN 'SCAN_REJECTED'
      WHEN NEW.status='DELETED' THEN 'OBJECT_DELETED'
      ELSE 'SCAN_STARTED'
    END,
    json_object('status',NEW.status,'scan_status',NEW.scan_status,'scanner_name',NEW.scanner_name,
      'scanner_version',NEW.scanner_version,'scanner_engine_version',NEW.scanner_engine_version,
      'scanner_signature_version',NEW.scanner_signature_version,
      'scanner_signature_updated_at',NEW.scanner_signature_updated_at,
      'scanner_attestation_sha256',NEW.scanner_attestation_sha256)
  );
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_audit_no_update
BEFORE UPDATE ON home_service_evidence_audit_events
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_AUDIT_APPEND_ONLY'); END;
CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_audit_no_delete
BEFORE DELETE ON home_service_evidence_audit_events
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_AUDIT_APPEND_ONLY'); END;
