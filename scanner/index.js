import { DurableObject } from "cloudflare:workers";

const PORT = 8080;
const INACTIVITY_TIMEOUT_MS = 60_000;
const MAX_START_ATTEMPTS = 20;

export class EvidenceScannerContainer extends DurableObject {
  starting;
  monitoring;

  constructor(ctx, env) {
    super(ctx, env);
    if (ctx.container.running) {
      void ctx.blockConcurrencyWhile(() => ctx.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS));
      this.observeExit();
    }
  }

  observeExit() {
    if (this.monitoring) return;
    this.monitoring = this.ctx.container.monitor()
      .then(() => console.log("BELYBUZ evidence scanner container exited"))
      .catch(error => console.error("BELYBUZ evidence scanner container failed", {
        exitCode: Number.isInteger(error?.exitCode) ? error.exitCode : null
      }))
      .finally(() => {
        this.monitoring = undefined;
      });
    this.ctx.waitUntil(this.monitoring);
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== "/v1/scan" || request.method !== "POST") {
      return Response.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
    }
    const key = this.env.HOME_SERVICE_SCANNER_ATTESTATION_KEY;
    if (typeof key !== "string" || new TextEncoder().encode(key).byteLength < 32) {
      return Response.json({ ok: false, error: "SCANNER_KEY_UNAVAILABLE" }, { status: 503 });
    }
    const headers = new Headers(request.headers);
    // Overwrite any caller-supplied value. The key never comes from the API payload.
    headers.set("x-belybuz-attestation-key", key);
    const forwarded = new Request(request, { headers });
    this.starting ??= this.startAndWaitForPort().finally(() => {
      this.starting = undefined;
    });
    try {
      await this.starting;
      const target = new URL(request.url);
      target.protocol = "http:";
      target.host = "container";
      const containerRequest = new Request(target, forwarded);
      containerRequest.headers.delete("host");
      return await this.ctx.container.getTcpPort(PORT).fetch(containerRequest);
    } catch {
      return Response.json({ ok: false, error: "SCANNER_NOT_READY" }, { status: 503 });
    }
  }

  async startAndWaitForPort() {
    const container = this.ctx.container;
    if (!container.running) {
      container.start({
        image: container.images.base,
        instance: "lite",
        enableInternet: false
      });
    }
    this.observeExit();
    await container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
    const port = container.getTcpPort(PORT);
    let lastError;
    for (let attempt = 0; attempt < MAX_START_ATTEMPTS; attempt++) {
      try {
        const response = await port.fetch("http://container/health", {
          signal: AbortSignal.timeout(500)
        });
        await response.body?.cancel();
        if (response.ok) return;
        lastError = new Error(`Scanner health returned ${response.status}`);
      } catch (error) {
        lastError = error;
      }
      await scheduler.wait(250);
    }
    throw new Error("Evidence scanner container failed readiness", { cause: lastError });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/v1/scan" || request.method !== "POST") {
      return Response.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
    }
    if (typeof env.HOME_SERVICE_SCANNER_ATTESTATION_KEY !== "string" ||
        new TextEncoder().encode(env.HOME_SERVICE_SCANNER_ATTESTATION_KEY).byteLength < 32) {
      return Response.json({ ok: false, error: "SCANNER_KEY_UNAVAILABLE" }, { status: 503 });
    }
    const namespace = env.SCANNER_CONTAINER.jurisdiction("eu");
    const stub = namespace.getByName("belybuz-home-service-scanner-preview");
    return stub.fetch(request);
  }
};
