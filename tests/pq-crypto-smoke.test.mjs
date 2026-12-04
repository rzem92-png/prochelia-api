import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { test } from "node:test";

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

test("isolated local Worker supports ML-KEM-768 and ML-DSA-44 operations", { timeout: 75000 }, async () => {
  const port = 8791;
  const endpoint = `http://127.0.0.1:${port}/self-test`;
  const child = spawn("npx", [
    "--yes",
    "wrangler@4.171.0",
    "dev",
    "--local",
    "--config",
    "wrangler.pq-smoke.jsonc",
    "--ip",
    "127.0.0.1",
    "--port",
    String(port),
    "--log-level",
    "error"
  ], {
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, CI: "true" }
  });

  let output = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => { output += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk) => { output += chunk; });

  try {
    const deadline = Date.now() + 45000;
    let response;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error(`Local Wrangler exited early. Output: ${output}`);
      }
      try {
        response = await fetch(endpoint, { signal: AbortSignal.timeout(2000) });
        if (response.status !== 404) break;
      } catch {
        // The local Worker is still starting.
      }
      await sleep(500);
    }

    assert.ok(response, `Local Worker did not start. Output: ${output}`);
    assert.equal(response.status, 200, `PQ smoke endpoint failed. Output: ${output}`);
    const result = await response.json();
    assert.deepEqual(result, {
      ok: true,
      algorithms: ["ML-KEM-768", "ML-DSA-44"],
      kemRoundTrip: true,
      signatureValid: true,
      alteredMessageRejected: true
    });
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await Promise.race([once(child, "exit"), sleep(3000)]);
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    }
  }
});
