const API_REPOS = Object.freeze([
  "rzem92-png/prochelia-api",
  "rzem92-png/-prochelia"
]);
const JSON_HEADERS = Object.freeze({ accept: "application/vnd.github+json" });

function unavailable(reason) {
  return { status: "NOT_CONNECTED", reason };
}

const MAX_EVIDENCE_RESPONSE_BYTES = 256 * 1024;

async function getJson(fetchImpl, url, headers) {
  const result = await fetchImpl(url, {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(5000),
    redirect: "error"
  });
  if (!result.ok) return { ok: false, status: result.status };
  const declaredLength = Number(result.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_EVIDENCE_RESPONSE_BYTES) {
    return { ok: false, status: 413 };
  }
  if (!result.body) return { ok: false, status: 502 };
  const reader = result.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_EVIDENCE_RESPONSE_BYTES) {
        await reader.cancel("EVIDENCE_RESPONSE_TOO_LARGE");
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, status: 502 };
  }
}

export async function collectNexusEvidence(env, fetchImpl = fetch) {
  const output = {
    collected_at: new Date().toISOString(),
    github: unavailable("READ_ONLY_TOKEN_NOT_CONFIGURED"),
    cloudflare: unavailable("READ_ONLY_TOKEN_NOT_CONFIGURED"),
    stripe: unavailable("TEST_RESTRICTED_KEY_NOT_CONFIGURED")
  };

  if (typeof env?.NEXUS_GITHUB_READ_TOKEN === "string" &&
      env.NEXUS_GITHUB_READ_TOKEN.length >= 20) {
    try {
      const headers = {
        ...JSON_HEADERS,
        authorization: "Bearer " + env.NEXUS_GITHUB_READ_TOKEN,
        "x-github-api-version": "2022-11-28"
      };
      const repos = await Promise.all(API_REPOS.map(async (repo) => {
        const [pulls, runs] = await Promise.all([
          getJson(fetchImpl, "https://api.github.com/repos/" + repo + "/pulls?state=open&per_page=100", headers),
          getJson(fetchImpl, "https://api.github.com/repos/" + repo + "/actions/runs?per_page=10", headers)
        ]);
        if (!pulls.ok || !runs.ok) return { repository: repo, status: "ERROR" };
        return {
          repository: repo,
          status: "CONNECTED_READ_ONLY",
          open_pull_requests: (Array.isArray(pulls.data) ? pulls.data : []).slice(0, 20).map((pr) => ({
            number: Number(pr.number),
            title: String(pr.title || "").slice(0, 180),
            state: pr.state,
            draft: Boolean(pr.draft),
            base: String(pr.base?.ref || "").slice(0, 100),
            head_sha: String(pr.head?.sha || "").slice(0, 64)
          })),
          recent_workflows: (runs.data?.workflow_runs || []).slice(0, 5).map((run) => ({
            name: String(run.name || "").slice(0, 120),
            status: run.status,
            conclusion: run.conclusion,
            head_sha: String(run.head_sha || "").slice(0, 64)
          }))
        };
      }));
      const allRepositoriesConnected = repos.length === API_REPOS.length &&
        repos.every((item) => item.status === "CONNECTED_READ_ONLY");
      output.github = {
        status: allRepositoriesConnected ? "CONNECTED_READ_ONLY" : "DEGRADED",
        repositories: repos
      };
    } catch {
      output.github = unavailable("GITHUB_READ_FAILED");
    }
  }

  const accountId = String(env?.NEXUS_CLOUDFLARE_ACCOUNT_ID || "");
  if (typeof env?.NEXUS_CLOUDFLARE_READ_TOKEN === "string" &&
      env.NEXUS_CLOUDFLARE_READ_TOKEN.length >= 20 &&
      /^[a-f0-9]{32}$/i.test(accountId)) {
    try {
      const headers = { authorization: "Bearer " + env.NEXUS_CLOUDFLARE_READ_TOKEN };
      const root = "https://api.cloudflare.com/client/v4/accounts/" + accountId;
      const r2Headers = { ...headers, "cf-r2-jurisdiction": "eu" };
      const [workers, databases, buckets] = await Promise.all([
        getJson(fetchImpl, root + "/workers/scripts", headers),
        getJson(fetchImpl, root + "/d1/database", headers),
        getJson(fetchImpl, root + "/r2/buckets", r2Headers)
      ]);
      if ([workers, databases, buckets].every((item) => item.ok)) {
        const r2BucketItems = buckets.data?.result?.buckets;
        if (!Array.isArray(r2BucketItems)) {
          throw new Error("INVALID_R2_BUCKET_LIST_RESPONSE");
        }
        output.cloudflare = {
          status: "CONNECTED_READ_ONLY",
          workers: (workers.data?.result || []).slice(0, 50).map((item) => ({
            id: String(item.id || "").slice(0, 120),
            modified_on: item.modified_on || null
          })),
          d1_databases: (databases.data?.result || []).slice(0, 50).map((item) => ({
            name: String(item.name || "").slice(0, 120),
            jurisdiction: item.jurisdiction || null,
            version: item.version || null
          })),
          r2_listing_jurisdiction: "eu",
          r2_buckets: r2BucketItems.slice(0, 50).map((item) => ({
            name: String(item.name || "").slice(0, 120),
            location: item.location || null
          }))
        };
      } else {
        output.cloudflare = unavailable("CLOUDFLARE_READ_FAILED");
      }
    } catch {
      output.cloudflare = unavailable("CLOUDFLARE_READ_FAILED");
    }
  }

  const stripeKey = env?.NEXUS_STRIPE_TEST_READ_KEY;
  if (typeof stripeKey === "string" &&
      stripeKey.startsWith("rk_test_") &&
      stripeKey.length >= 20) {
    try {
      const headers = {
        authorization: "Basic " + btoa(stripeKey + ":"),
        accept: "application/json"
      };
      const account = await getJson(fetchImpl, "https://api.stripe.com/v1/account", headers);
      if (account.ok) {
        output.stripe = {
          status: "CONNECTED_TEST_READ_ONLY",
          livemode: account.data?.livemode === true,
          country: account.data?.country || null,
          default_currency: account.data?.default_currency || null
        };
        if (output.stripe.livemode) {
          output.stripe = unavailable("LIVE_MODE_KEY_REJECTED");
        }
      } else {
        output.stripe = unavailable("STRIPE_TEST_READ_FAILED");
      }
    } catch {
      output.stripe = unavailable("STRIPE_TEST_READ_FAILED");
    }
  }

  return output;
}
