export async function createFirstOrganizationForOwner(db, {
  userId,
  displayName,
  legalName = null,
  countryCode = "FR"
}) {
  if (!db || !userId || !displayName || !/^[A-Z]{2}$/.test(countryCode)) {
    return { created: false, reason: "INVALID_INPUT" };
  }

  const organizationId = crypto.randomUUID();
  const membershipId = crypto.randomUUID();

  // D1 batch is transactional. The first insert succeeds only while no
  // organization exists and the authenticated bootstrap user is the active
  // initial manager. The second insert can only attach that exact new row.
  const createOrganization = db.prepare(
    `INSERT INTO organizations
       (id, legal_name, display_name, country_code, status, created_by_user_id)
     SELECT ?, ?, ?, ?, 'active', ?
      WHERE NOT EXISTS (SELECT 1 FROM organizations)
        AND EXISTS (
          SELECT 1 FROM users
           WHERE id = ? AND role = 'gerante' AND status = 'active'
        )`
  ).bind(organizationId, legalName, displayName, countryCode, userId, userId);

  const createOwnerMembership = db.prepare(
    `INSERT INTO organization_memberships
       (id, organization_id, user_id, role, status, invited_by_user_id, activated_at)
     SELECT ?, ?, ?, 'OWNER', 'active', ?, CURRENT_TIMESTAMP
      WHERE EXISTS (
        SELECT 1 FROM organizations
         WHERE id = ? AND created_by_user_id = ? AND status = 'active'
      )`
  ).bind(membershipId, organizationId, userId, userId, organizationId, userId);

  const results = await db.batch([createOrganization, createOwnerMembership]);
  const organizationCreated = Number(results?.[0]?.meta?.changes || 0) === 1;
  const membershipCreated = Number(results?.[1]?.meta?.changes || 0) === 1;

  return {
    created: organizationCreated && membershipCreated,
    organizationId: organizationCreated && membershipCreated ? organizationId : null,
    reason: organizationCreated && membershipCreated ? null : "BOOTSTRAP_ALREADY_USED_OR_NOT_ELIGIBLE"
  };
}
