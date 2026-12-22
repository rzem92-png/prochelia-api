-- BELYBUZ — read-only historical tenant mapping audit.
-- Run ONLY against a restored, isolated D1 copy after migrations 0023/0024.
-- This script intentionally contains SELECT statements only: it never assigns tenant_id.
-- A candidate is NOT an authorization to backfill; verify ownership and legal/business context first.

-- 1) Client rows: one active organization membership for the linked user is only a candidate.
WITH active_user_orgs AS (
  SELECT m.user_id, COUNT(DISTINCT m.organization_id) AS org_count,
         MIN(m.organization_id) AS only_org_id
    FROM organization_memberships m
    JOIN organizations o ON o.id = m.organization_id
   WHERE m.status = 'active' AND o.status = 'active'
   GROUP BY m.user_id
)
SELECT c.id AS record_id, c.user_id AS owner_user_id,
       CASE WHEN COALESCE(a.org_count,0)=0 THEN 'NO_ACTIVE_MEMBERSHIP'
            WHEN a.org_count=1 THEN 'UNIQUE_CANDIDATE_REQUIRES_REVIEW'
            ELSE 'AMBIGUOUS_MULTIPLE_ORGANIZATIONS' END AS mapping_status,
       CASE WHEN a.org_count=1 THEN a.only_org_id ELSE NULL END AS candidate_tenant_id
  FROM clients c LEFT JOIN active_user_orgs a ON a.user_id=c.user_id
 ORDER BY mapping_status, record_id;

-- 2) Intervenants: same conservative one-membership candidate rule.
WITH active_user_orgs AS (
  SELECT m.user_id, COUNT(DISTINCT m.organization_id) AS org_count,
         MIN(m.organization_id) AS only_org_id
    FROM organization_memberships m
    JOIN organizations o ON o.id = m.organization_id
   WHERE m.status = 'active' AND o.status = 'active'
   GROUP BY m.user_id
)
SELECT i.id AS record_id, i.user_id AS owner_user_id,
       CASE WHEN COALESCE(a.org_count,0)=0 THEN 'NO_ACTIVE_MEMBERSHIP'
            WHEN a.org_count=1 THEN 'UNIQUE_CANDIDATE_REQUIRES_REVIEW'
            ELSE 'AMBIGUOUS_MULTIPLE_ORGANIZATIONS' END AS mapping_status,
       CASE WHEN a.org_count=1 THEN a.only_org_id ELSE NULL END AS candidate_tenant_id
  FROM intervenants i LEFT JOIN active_user_orgs a ON a.user_id=i.user_id
 ORDER BY mapping_status, record_id;

-- 3) Missions: only a matching, independently unique client and intervenant tenant is a candidate.
WITH active_user_orgs AS (
  SELECT m.user_id, COUNT(DISTINCT m.organization_id) AS org_count,
         MIN(m.organization_id) AS only_org_id
    FROM organization_memberships m
    JOIN organizations o ON o.id = m.organization_id
   WHERE m.status = 'active' AND o.status = 'active'
   GROUP BY m.user_id
), client_map AS (
  SELECT c.id, a.org_count, a.only_org_id
    FROM clients c LEFT JOIN active_user_orgs a ON a.user_id=c.user_id
), intervenant_map AS (
  SELECT i.id, a.org_count, a.only_org_id
    FROM intervenants i LEFT JOIN active_user_orgs a ON a.user_id=i.user_id
)
SELECT x.id AS record_id, cm.only_org_id AS client_candidate_tenant_id,
       im.only_org_id AS intervenant_candidate_tenant_id,
       CASE WHEN cm.org_count=1 AND im.org_count=1 AND cm.only_org_id=im.only_org_id
              THEN 'UNIQUE_MATCH_REQUIRES_REVIEW'
            WHEN cm.org_count=1 AND im.org_count=1 AND cm.only_org_id<>im.only_org_id
              THEN 'PARTY_TENANT_MISMATCH'
            WHEN x.intervenant_id IS NULL THEN 'MISSING_INTERVENANT_LINK'
            ELSE 'AMBIGUOUS_OR_UNMAPPED_PARTY' END AS mapping_status,
       CASE WHEN cm.org_count=1 AND im.org_count=1 AND cm.only_org_id=im.only_org_id
              THEN cm.only_org_id ELSE NULL END AS candidate_tenant_id
  FROM missions x
  LEFT JOIN client_map cm ON cm.id=x.client_id
  LEFT JOIN intervenant_map im ON im.id=x.intervenant_id
 ORDER BY mapping_status, record_id;

-- 4) Dependent records inherit a candidate ONLY from a uniquely reviewed mission mapping.
WITH active_user_orgs AS (
  SELECT m.user_id, COUNT(DISTINCT m.organization_id) AS org_count,
         MIN(m.organization_id) AS only_org_id
    FROM organization_memberships m
    JOIN organizations o ON o.id = m.organization_id
   WHERE m.status='active' AND o.status='active'
   GROUP BY m.user_id
), client_map AS (
  SELECT c.id, a.org_count, a.only_org_id FROM clients c
  LEFT JOIN active_user_orgs a ON a.user_id=c.user_id
), intervenant_map AS (
  SELECT i.id, a.org_count, a.only_org_id FROM intervenants i
  LEFT JOIN active_user_orgs a ON a.user_id=i.user_id
), mission_map AS (
  SELECT x.id,
         CASE WHEN cm.org_count=1 AND im.org_count=1 AND cm.only_org_id=im.only_org_id
              THEN cm.only_org_id ELSE NULL END AS candidate_tenant_id,
         CASE WHEN cm.org_count=1 AND im.org_count=1 AND cm.only_org_id=im.only_org_id
              THEN 'UNIQUE_MATCH_REQUIRES_REVIEW' ELSE 'AMBIGUOUS_OR_UNMAPPED_MISSION' END AS mapping_status
    FROM missions x
    LEFT JOIN client_map cm ON cm.id=x.client_id
    LEFT JOIN intervenant_map im ON im.id=x.intervenant_id
)
SELECT 'paiements' AS source_table, p.id AS record_id, mm.mapping_status,
       mm.candidate_tenant_id
  FROM paiements p LEFT JOIN mission_map mm ON mm.id=p.mission_id
UNION ALL
SELECT 'evaluations', e.id, mm.mapping_status, mm.candidate_tenant_id
  FROM evaluations e LEFT JOIN mission_map mm ON mm.id=e.mission_id
UNION ALL
SELECT 'conflits', d.id, mm.mapping_status, mm.candidate_tenant_id
  FROM conflits d LEFT JOIN mission_map mm ON mm.id=d.mission_id
UNION ALL
SELECT 'disponibilites', a.id,
       CASE WHEN i.id IS NULL THEN 'ORPHAN_INTERVENANT_REFERENCE'
            WHEN iu.org_count=1 THEN 'UNIQUE_CANDIDATE_REQUIRES_REVIEW'
            WHEN COALESCE(iu.org_count,0)=0 THEN 'NO_ACTIVE_MEMBERSHIP'
            ELSE 'AMBIGUOUS_MULTIPLE_ORGANIZATIONS' END,
       CASE WHEN i.id IS NOT NULL AND iu.org_count=1 THEN iu.only_org_id ELSE NULL END
  FROM disponibilites a
  LEFT JOIN intervenants i ON i.id=a.intervenant_id
  LEFT JOIN active_user_orgs iu ON iu.user_id=i.user_id
ORDER BY source_table, record_id;

-- 5) User-owned documents and journal rows remain ambiguous if the user belongs to multiple organizations.
WITH active_user_orgs AS (
  SELECT m.user_id, COUNT(DISTINCT m.organization_id) AS org_count,
         MIN(m.organization_id) AS only_org_id
    FROM organization_memberships m
    JOIN organizations o ON o.id=m.organization_id
   WHERE m.status='active' AND o.status='active'
   GROUP BY m.user_id
)
SELECT 'documents' AS source_table, d.id AS record_id,
       CASE WHEN a.org_count=1 THEN 'UNIQUE_CANDIDATE_REQUIRES_REVIEW'
            WHEN COALESCE(a.org_count,0)=0 THEN 'NO_ACTIVE_MEMBERSHIP'
            ELSE 'AMBIGUOUS_MULTIPLE_ORGANIZATIONS' END AS mapping_status,
       CASE WHEN a.org_count=1 THEN a.only_org_id ELSE NULL END AS candidate_tenant_id
  FROM documents d LEFT JOIN active_user_orgs a ON a.user_id=d.user_id
UNION ALL
SELECT 'journal', j.id,
       CASE WHEN a.org_count=1 THEN 'UNIQUE_CANDIDATE_REQUIRES_REVIEW'
            WHEN COALESCE(a.org_count,0)=0 THEN 'NO_ACTIVE_MEMBERSHIP'
            ELSE 'AMBIGUOUS_MULTIPLE_ORGANIZATIONS' END,
       CASE WHEN a.org_count=1 THEN a.only_org_id ELSE NULL END
  FROM journal j LEFT JOIN active_user_orgs a ON a.user_id=j.user_id
ORDER BY source_table, record_id;


-- 6) Financial records: derive candidates only from a linked mission or an already reviewed wallet scope.
WITH active_user_orgs AS (
  SELECT m.user_id, COUNT(DISTINCT m.organization_id) AS org_count,
         MIN(m.organization_id) AS only_org_id
    FROM organization_memberships m
    JOIN organizations o ON o.id=m.organization_id
   WHERE m.status='active' AND o.status='active'
   GROUP BY m.user_id
), client_map AS (
  SELECT c.id, a.org_count, a.only_org_id FROM clients c
  LEFT JOIN active_user_orgs a ON a.user_id=c.user_id
), intervenant_map AS (
  SELECT i.id, a.org_count, a.only_org_id FROM intervenants i
  LEFT JOIN active_user_orgs a ON a.user_id=i.user_id
), mission_map AS (
  SELECT x.id,
         CASE WHEN cm.org_count=1 AND im.org_count=1 AND cm.only_org_id=im.only_org_id
              THEN cm.only_org_id ELSE NULL END AS candidate_tenant_id
    FROM missions x
    LEFT JOIN client_map cm ON cm.id=x.client_id
    LEFT JOIN intervenant_map im ON im.id=x.intervenant_id
)
SELECT 'payment_transactions' AS source_table, p.id AS record_id,
       CASE WHEN mm.candidate_tenant_id IS NOT NULL THEN 'UNIQUE_MISSION_CANDIDATE_REQUIRES_REVIEW'
            ELSE 'AMBIGUOUS_OR_UNMAPPED_FINANCIAL_RECORD' END AS mapping_status,
       mm.candidate_tenant_id
  FROM payment_transactions p LEFT JOIN mission_map mm ON mm.id=p.mission_id
UNION ALL
SELECT 'payment_disputes', d.id,
       CASE WHEN mm.candidate_tenant_id IS NOT NULL THEN 'UNIQUE_MISSION_CANDIDATE_REQUIRES_REVIEW'
            ELSE 'AMBIGUOUS_OR_UNMAPPED_FINANCIAL_RECORD' END,
       mm.candidate_tenant_id
  FROM payment_disputes d LEFT JOIN mission_map mm ON mm.id=d.mission_id
UNION ALL
SELECT 'payment_reconciliation', r.id,
       CASE WHEN p.id IS NULL THEN 'ORPHAN_TRANSACTION_REFERENCE'
            WHEN r.tenant_id IS NOT NULL AND p.tenant_id IS NOT NULL AND r.tenant_id<>p.tenant_id
              THEN 'RECONCILIATION_TRANSACTION_TENANT_MISMATCH'
            WHEN r.tenant_id IS NOT NULL THEN 'EXISTING_TENANT_REQUIRES_REVIEW'
            WHEN p.tenant_id IS NOT NULL THEN 'EXISTING_TENANT_REQUIRES_REVIEW'
            ELSE 'AMBIGUOUS_OR_UNMAPPED_FINANCIAL_RECORD' END,
       CASE WHEN r.tenant_id IS NOT NULL AND p.tenant_id IS NOT NULL AND r.tenant_id<>p.tenant_id
              THEN NULL ELSE COALESCE(r.tenant_id,p.tenant_id) END
  FROM payment_reconciliation r
  LEFT JOIN payment_transactions p ON p.id=r.internal_transaction_id
UNION ALL
SELECT 'payment_audit', a.id,
       CASE WHEN p.id IS NOT NULL AND p.tenant_id IS NOT NULL
                  AND mm.candidate_tenant_id IS NOT NULL AND p.tenant_id<>mm.candidate_tenant_id
              THEN 'TRANSACTION_MISSION_TENANT_MISMATCH'
            WHEN p.id IS NULL AND a.transaction_id IS NOT NULL THEN 'ORPHAN_TRANSACTION_REFERENCE'
            WHEN p.tenant_id IS NOT NULL THEN 'EXISTING_TENANT_REQUIRES_REVIEW'
            WHEN mm.candidate_tenant_id IS NOT NULL THEN 'UNIQUE_MISSION_CANDIDATE_REQUIRES_REVIEW'
            ELSE 'AMBIGUOUS_OR_UNMAPPED_FINANCIAL_RECORD' END,
       CASE WHEN p.id IS NOT NULL AND p.tenant_id IS NOT NULL
                  AND mm.candidate_tenant_id IS NOT NULL AND p.tenant_id<>mm.candidate_tenant_id
              THEN NULL ELSE COALESCE(p.tenant_id,mm.candidate_tenant_id) END
  FROM payment_audit a
  LEFT JOIN payment_transactions p ON p.id=a.transaction_id
  LEFT JOIN mission_map mm ON mm.id=a.mission_id
UNION ALL
SELECT 'payout_requests', r.id,
       CASE WHEN r.tenant_id IS NOT NULL THEN 'EXISTING_TENANT_REQUIRES_REVIEW'
            WHEN u.org_count=1 THEN 'UNIQUE_USER_CANDIDATE_REQUIRES_REVIEW'
            WHEN COALESCE(u.org_count,0)=0 THEN 'NO_ACTIVE_MEMBERSHIP'
            ELSE 'AMBIGUOUS_MULTIPLE_ORGANIZATIONS' END,
       COALESCE(r.tenant_id,CASE WHEN u.org_count=1 THEN u.only_org_id ELSE NULL END)
  FROM payout_requests r
  LEFT JOIN active_user_orgs u ON u.user_id=r.user_id
ORDER BY source_table, record_id;
