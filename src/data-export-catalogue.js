// Versioned export contract. New scopes/categories must not be enabled by
// adding request strings alone: each requires reviewed ownership SQL,
// projection, redaction, retention, audit and adversarial tests.
export const EXPORT_CATALOGUE_VERSION = 1;

export const EXPORT_CATALOGUE = Object.freeze({
  version: EXPORT_CATALOGUE_VERSION,
  scopes: Object.freeze({
    PERSONAL: Object.freeze({
      formats: Object.freeze(["JSON"]),
      categories: Object.freeze({
        profile: Object.freeze({
          table: "users",
          ownership: "users.id = authenticated_user_id",
          fields: Object.freeze([
            "id", "role", "email", "first_name", "last_name", "phone",
            "status", "created_at", "updated_at"
          ]),
          exclusions: Object.freeze([
            "password_hash", "session_tokens", "authentication_secrets",
            "third_party_records", "private_evidence"
          ])
        })
      })
    })
  }),
  excludedScopes: Object.freeze(["ORGANIZATION", "DATA_SUBJECT"]),
  excludedFormats: Object.freeze(["CSV", "ZIP"]),
  excludedCategories: Object.freeze([
    "clients", "intervenants", "organizations", "organization_memberships",
    "missions", "evaluations", "disponibilites", "paiements", "documents",
    "conflits", "journal", "finance", "private_evidence"
  ])
});

export function resolveExportPlan({ scope = "PERSONAL", format = "JSON", categories = [] } = {}) {
  const scopeDefinition = EXPORT_CATALOGUE.scopes[scope];
  if (!scopeDefinition) return { error: "EXPORT_SCOPE_NOT_SUPPORTED" };
  if (!scopeDefinition.formats.includes(format)) return { error: "EXPORT_FORMAT_NOT_SUPPORTED" };
  if (!Array.isArray(categories) || categories.length !== 1) return { error: "EXPORT_CATEGORY_NOT_SUPPORTED" };
  const category = scopeDefinition.categories[categories[0]];
  if (!category) return { error: "EXPORT_CATEGORY_NOT_SUPPORTED" };
  return {
    value: Object.freeze({
      catalogue_version: EXPORT_CATALOGUE_VERSION,
      scope_type: scope,
      format,
      categories: Object.freeze([categories[0]]),
      projection: category.fields
    })
  };
}
