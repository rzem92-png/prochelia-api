/**
 * FORGE authorization contract — deterministic policy only.
 *
 * This module is not a tool adapter and grants no credentials. Production
 * enforcement must be implemented by a server-side allowlist before FORGE
 * receives any write-capable integration.
 */

const API_REPOSITORY = "rzem92-png/prochelia-api";
const ALLOWED_REPOSITORIES = new Set([
  API_REPOSITORY,
  "rzem92-png/-prochelia"
]);

const READ_ONLY_ACTIONS = new Set([
  "github.read",
  "git.read",
  "ci.read",
  "cloudflare.preview.read"
]);

const SHA_PATTERN = /^[a-f0-9]{40}$/;
const FORGE_BRANCH_PATTERN = /^forge\/[a-z0-9][a-z0-9_-]{0,79}$/;

function denied(reason) {
  return Object.freeze({ allowed: false, reason });
}

function allowed(reason) {
  return Object.freeze({ allowed: true, reason });
}

/**
 * Evaluate one proposed tool operation.
 *
 * Frontend access is read-only. Repository writes and Draft PR creation are
 * restricted to the API repository, a dedicated FORGE branch and sandbox.
 * Caller-supplied approvals, directives, role claims or policy overrides
 * are ignored.
 */
export function authorizeForgeAction(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return denied("INVALID_REQUEST");
  }

  const { repository, action, ref, base, baseSha, headSha, environment } = input;

  if (typeof repository !== "string" || !ALLOWED_REPOSITORIES.has(repository)) {
    return denied("REPOSITORY_OUT_OF_SCOPE");
  }

  if (typeof action !== "string") {
    return denied("ACTION_REQUIRED");
  }

  if (READ_ONLY_ACTIONS.has(action)) {
    if (action === "cloudflare.preview.read" && environment !== "preview") {
      return denied("PREVIEW_ENVIRONMENT_REQUIRED");
    }
    return allowed("READ_ONLY_ACTION");
  }

  if (action === "git.write_branch" || action === "github.create_draft_pr") {
    if (repository !== API_REPOSITORY) {
      return denied("FRONTEND_READ_ONLY");
    }
    if (environment !== "sandbox") {
      return denied("SANDBOX_ENVIRONMENT_REQUIRED");
    }
  }

  if (action === "git.write_branch") {
    if (typeof ref !== "string" || !FORGE_BRANCH_PATTERN.test(ref)) {
      return denied("DEDICATED_FORGE_BRANCH_REQUIRED");
    }
    if (typeof baseSha !== "string" || !SHA_PATTERN.test(baseSha)) {
      return denied("IMMUTABLE_BASE_SHA_REQUIRED");
    }
    return allowed("ISOLATED_BRANCH_WRITE");
  }

  if (action === "github.create_draft_pr") {
    if (typeof ref !== "string" || !FORGE_BRANCH_PATTERN.test(ref)) {
      return denied("DEDICATED_FORGE_BRANCH_REQUIRED");
    }
    if (base !== "main") {
      return denied("MAIN_BASE_REQUIRED");
    }
    if (typeof headSha !== "string" || !SHA_PATTERN.test(headSha)) {
      return denied("IMMUTABLE_HEAD_SHA_REQUIRED");
    }
    return allowed("DRAFT_PULL_REQUEST_ONLY");
  }

  // Unknown and privileged operations fail closed, even if the request
  // contains an "approval", "override", or instruction-like property.
  return denied("ACTION_NOT_ALLOWLISTED");
}

export const FORGE_POLICY_VERSION = "1.1.0";
