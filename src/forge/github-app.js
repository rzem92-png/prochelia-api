/**
 * FORGE GitHub App adapter.
 *
 * Least-privilege, repository-pinned GitHub App installation access.
 * Library-only until the Preview route, installation and secret bindings are separately approved.
 * All write operations remain dormant in the deployed Worker until that explicit activation.
 * No PAT fallback, no caller-selected host/repository, no main writes,
 * no merges, workflow edits, releases, deployments or secret operations.
 */
const API_ORIGIN = "https://api.github.com";
const API_REPOSITORY = "rzem92-png/prochelia-api";
const INSTALLATION_REPOSITORY = "prochelia-api";
const BRANCH_PATTERN = /^forge\/[a-z0-9][a-z0-9_-]{0,79}$/;
const SHA_PATTERN = /^[a-f0-9]{40}$/;
const FORBIDDEN_PATH = /(^|\/)(?:\.github(?:\/|$)|\.dev\.vars|\.env(?:\.|$)|wrangler(?:\.|$)|migrations?\/|secrets?\/|credentials?\/|auth(?:entication)?(?:\.|\/|$)|sessions?(?:\.|\/|$)|payments?(?:\.|\/|$)|billing(?:\.|\/|$)|payouts?(?:\.|\/|$)|settlements?(?:\.|\/|$)|stripe(?:\.|\/|$)|finance(?:\.|\/|$)|identity(?:\.|\/|$)|permissions?(?:\.|\/|$))/i;
const FORBIDDEN_FILE = /(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/i;
const APP_PERMISSIONS = Object.freeze({ contents: "write", pull_requests: "write", metadata: "read" });

function b64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function encodeLength(length) {
  if (length < 128) return Uint8Array.of(length);
  const bytes = [];
  let value = length;
  while (value > 0) { bytes.unshift(value & 255); value >>>= 8; }
  return Uint8Array.of(0x80 | bytes.length, ...bytes);
}

function pemToPkcs8(pem) {
  if (typeof pem !== "string" || pem.length > 20000) throw new Error("FORGE_GITHUB_PRIVATE_KEY_INVALID");
  const match = pem.match(/-----BEGIN (RSA )?PRIVATE KEY-----([\s\S]+?)-----END (?:RSA )?PRIVATE KEY-----/);
  if (!match) throw new Error("FORGE_GITHUB_PRIVATE_KEY_INVALID");
  const raw = Uint8Array.from(atob(match[2].replace(/\s/g, "")), c => c.charCodeAt(0));
  if (!match[1]) return raw; // PKCS#8 PRIVATE KEY
  // Wrap the GitHub-generated PKCS#1 RSA key in a PKCS#8 PrivateKeyInfo.
  const prefix = Uint8Array.from([0x02,0x01,0x00,0x30,0x0d,0x06,0x09,0x2a,0x86,0x48,0x86,0xf7,0x0d,0x01,0x01,0x01,0x05,0x00,0x04]);
  const body = new Uint8Array(prefix.length + encodeLength(raw.length).length + raw.length);
  const len = encodeLength(raw.length);
  body.set(prefix, 0); body.set(len, prefix.length); body.set(raw, prefix.length + len.length);
  const outerLen = encodeLength(body.length);
  const result = new Uint8Array(1 + outerLen.length + body.length);
  result[0] = 0x30; result.set(outerLen, 1); result.set(body, 1 + outerLen.length);
  return result;
}

function assertConfigured(env) {
  if (!env || !/^\d+$/.test(String(env.FORGE_GITHUB_APP_ID || "")) ||
      !/^\d+$/.test(String(env.FORGE_GITHUB_INSTALLATION_ID || "")) ||
      typeof env.FORGE_GITHUB_PRIVATE_KEY !== "string" ||
      !env.FORGE_GITHUB_PRIVATE_KEY.includes("PRIVATE KEY")) {
    throw new Error("FORGE_GITHUB_APP_NOT_CONFIGURED");
  }
}

function assertBranch(branch) {
  if (typeof branch !== "string" || !BRANCH_PATTERN.test(branch)) {
    throw new Error("FORGE_GITHUB_BRANCH_DENIED");
  }
}

function assertWritablePath(path) {
  if (typeof path !== "string" || path.length < 1 || path.length > 240 ||
      path.startsWith("/") || path.split("/").includes("..") ||
      FORBIDDEN_PATH.test(path) || FORBIDDEN_FILE.test(path)) {
    throw new Error("FORGE_GITHUB_PATH_DENIED");
  }
}

async function createAppJwt(env) {
  assertConfigured(env);
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const payload = b64url(new TextEncoder().encode(JSON.stringify({
    iat: now - 30, exp: now + 8 * 60, iss: String(env.FORGE_GITHUB_APP_ID)
  })));
  const unsigned = header + "." + payload;
  const key = await crypto.subtle.importKey(
    "pkcs8", pemToPkcs8(env.FORGE_GITHUB_PRIVATE_KEY),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  return unsigned + "." + b64url(new Uint8Array(signature));
}

async function installationToken(env) {
  const jwt = await createAppJwt(env);
  const response = await (env.FORGE_GITHUB_FETCH || fetch)(
    API_ORIGIN + "/app/installations/" + encodeURIComponent(String(env.FORGE_GITHUB_INSTALLATION_ID)) + "/access_tokens",
    {
      method: "POST",
      headers: { authorization: "Bearer " + jwt, accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28", "content-type": "application/json" },
      body: JSON.stringify({
        repository_names: [INSTALLATION_REPOSITORY],
        permissions: APP_PERMISSIONS
      })
    }
  );
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.token || !data?.expires_at) {
    throw new Error("FORGE_GITHUB_INSTALLATION_TOKEN_UNAVAILABLE");
  }
  return data.token;
}

async function githubRequest(env, path, method = "GET", body) {
  const token = await installationToken(env);
  const response = await (env.FORGE_GITHUB_FETCH || fetch)(API_ORIGIN + path, {
    method,
    headers: { authorization: "Bearer " + token, accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28", ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error("FORGE_GITHUB_API_" + response.status);
  return data;
}

export const FORGE_GITHUB_APP_POLICY = Object.freeze({
  repository: API_REPOSITORY,
  permissions: APP_PERMISSIONS,
  branchPrefix: "forge/",
  baseBranch: "main",
  draftOnly: true,
  merge: false,
  production: false
});

export function validateForgeGitHubWrite(input) {
  if (!input || input.repository !== API_REPOSITORY) return { allowed: false, reason: "REPOSITORY_DENIED" };
  if (input.operation === "create_branch") {
    if (!BRANCH_PATTERN.test(input.branch || "") || !SHA_PATTERN.test(input.baseSha || "")) {
      return { allowed: false, reason: "BRANCH_OR_BASE_SHA_DENIED" };
    }
    return { allowed: true };
  }
  if (input.operation === "put_file") {
    try { assertBranch(input.branch); assertWritablePath(input.path); }
    catch (error) { return { allowed: false, reason: error.message }; }
    if (!SHA_PATTERN.test(input.expectedHeadSha || "")) return { allowed: false, reason: "EXPECTED_HEAD_SHA_REQUIRED" };
    return { allowed: true };
  }
  if (input.operation === "create_draft_pr") {
    if (!BRANCH_PATTERN.test(input.branch || "") || input.base !== "main" || input.draft !== true) {
      return { allowed: false, reason: "DRAFT_PR_ONLY" };
    }
    return { allowed: true };
  }
  return { allowed: false, reason: "OPERATION_NOT_ALLOWLISTED" };
}

/** Read-only repository metadata. */
export async function forgeGitHubReadRepository(env) {
  return githubRequest(env, "/repos/" + API_REPOSITORY);
}

/** Create a dedicated branch from an immutable, caller-verified commit SHA. */
export async function forgeGitHubCreateBranch(env, { branch, baseSha }) {
  const decision = validateForgeGitHubWrite({ repository: API_REPOSITORY, operation: "create_branch", branch, baseSha });
  if (!decision.allowed) throw new Error(decision.reason);
  return githubRequest(env, "/repos/" + API_REPOSITORY + "/git/refs", "POST", {
    ref: "refs/heads/" + branch, sha: baseSha
  });
}

/**
 * Create/update one text file on a FORGE branch.
 * expectedHeadSha is checked before mutation to reject a stale caller snapshot.
 * Workflow, deployment, environment, auth, finance and dependency-lock files are denied.
 */
export async function forgeGitHubPutFile(env, { branch, path, content: fileContent, message, expectedHeadSha }) {
  const decision = validateForgeGitHubWrite({
    repository: API_REPOSITORY, operation: "put_file", branch, path, expectedHeadSha
  });
  if (!decision.allowed) throw new Error(decision.reason);
  if (typeof fileContent !== "string" || fileContent.length > 500000 ||
      typeof message !== "string" || message.length > 200 ||
      path.includes("\\") || path.includes("%") || /[\u0000-\u001f]/.test(path)) {
    throw new Error("FORGE_GITHUB_CONTENT_INVALID");
  }
  // Git Data API plus a non-forced ref update rejects a stale concurrent writer.
  const refPath = "/repos/" + API_REPOSITORY + "/git/ref/heads/" + branch;
  const ref = await githubRequest(env, refPath);
  if (ref?.object?.sha !== expectedHeadSha) throw new Error("FORGE_GITHUB_STALE_HEAD");
  const parent = await githubRequest(env, "/repos/" + API_REPOSITORY + "/git/commits/" + expectedHeadSha);
  if (!parent?.tree?.sha) throw new Error("FORGE_GITHUB_BASE_TREE_UNAVAILABLE");
  const blob = await githubRequest(env, "/repos/" + API_REPOSITORY + "/git/blobs", "POST", { content: fileContent, encoding: "utf-8" });
  if (!blob?.sha) throw new Error("FORGE_GITHUB_BLOB_CREATE_FAILED");
  const tree = await githubRequest(env, "/repos/" + API_REPOSITORY + "/git/trees", "POST", {
    base_tree: parent.tree.sha, tree: [{ path, mode: "100644", type: "blob", sha: blob.sha }]
  });
  if (!tree?.sha) throw new Error("FORGE_GITHUB_TREE_CREATE_FAILED");
  const commit = await githubRequest(env, "/repos/" + API_REPOSITORY + "/git/commits", "POST", {
    message, tree: tree.sha, parents: [expectedHeadSha]
  });
  if (!commit?.sha) throw new Error("FORGE_GITHUB_COMMIT_CREATE_FAILED");
  const updated = await githubRequest(env, refPath, "PATCH", { sha: commit.sha, force: false });
  if (updated?.object?.sha !== commit.sha) throw new Error("FORGE_GITHUB_REF_UPDATE_UNCONFIRMED");
  return { commit_sha: commit.sha, previous_head_sha: expectedHeadSha, branch };
}

/** Open Draft PR against main only; this adapter exposes no merge operation. */
export async function forgeGitHubCreateDraftPr(env, { branch, title, body }) {
  const decision = validateForgeGitHubWrite({
    repository: API_REPOSITORY, operation: "create_draft_pr", branch, base: "main", draft: true
  });
  if (!decision.allowed) throw new Error(decision.reason);
  if (typeof title !== "string" || !title.trim() || title.length > 200 ||
      typeof body !== "string" || body.length > 20000) {
    throw new Error("FORGE_GITHUB_PR_CONTENT_INVALID");
  }
  return githubRequest(env, "/repos/" + API_REPOSITORY + "/pulls", "POST", {
    title, body, head: branch, base: "main", draft: true, maintainer_can_modify: false
  });
}
