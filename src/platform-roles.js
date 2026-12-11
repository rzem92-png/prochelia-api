// Canonical platform-role normalization shared by authorization surfaces.
// Tenant membership roles are resolved separately and are never platform roles.
export function normalizePlatformRole(role) {
  return String(role ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

const PLATFORM_ADMINISTRATOR_ROLES = new Set([
  "gerante",
  "admin",
  "administrateur"
]);

export function isPlatformAdministratorRole(role) {
  return PLATFORM_ADMINISTRATOR_ROLES.has(normalizePlatformRole(role));
}
