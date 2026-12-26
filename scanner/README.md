# BELYBUZ private evidence scanner (Preview candidate)

This directory is a separate Worker + Cloudflare Container candidate for the existing API adapter contract in docs/home-service-evidence-scanner-contract.md.

## Security boundary

- No public Worker URL: workers_dev and preview URLs are disabled; no public route is configured.
- The API must call this Worker only through a Cloudflare service binding.
- The Worker adds its own HOME_SERVICE_SCANNER_ATTESTATION_KEY secret to the internal container request. It overwrites any caller-provided value. The container never logs request headers or evidence content.
- Container runtime Internet access is disabled. ClamAV signatures are refreshed at image build time; a missing or older-than-24-hour daily database makes health checks and scans fail closed.
- The Durable Object namespace is accessed through `jurisdiction("eu")`; Cloudflare documents that this constrains eligible Container placement to EU locations, though the Container is not guaranteed to run in the same datacenter as its Durable Object. The image is configured with `jurisdictions: ["eu"]` so Wrangler targets the EU Container image registry. Image/snapshot residency and any remaining account-specific storage behavior still require written Cloudflare confirmation before deployment involving regulated evidence.
- Only JPEG, PNG and PDF magic bytes are accepted. Maximum request size is 10 MiB; ClamAV scan recursion, file count, scan size and scan time are bounded. ClamAV limit-exceeded and encrypted-document/archive alerts are enabled; incomplete scans can never be attested CLEAN.

## Required Preview setup — not performed by CI

1. Confirm Cloudflare's image/snapshot storage residency for the selected account and Container image workflow.
2. Provision the Worker using this Wrangler config and bind it to the API Preview Worker as HOME_SERVICE_EVIDENCE_SCANNER only.
3. Set HOME_SERVICE_SCANNER_ATTESTATION_KEY as a secret in both Preview Workers using the approved secret process. Never commit or log it.
4. Verify the Durable Object namespace is accessed with EU jurisdiction and confirm actual runtime placement.
5. Run EICAR, clean JPEG/PNG/PDF, MIME spoof, digest mismatch, partial/chunked body, over-limit, timeout, stale-database, scanner outage, HMAC replay and tenant/object binding tests against a private Preview R2 object.
6. Rebuild and deploy the image at least daily. If the daily signature database is older than 24 hours, scans remain unavailable by design.

CI runs Python contract tests, builds the Docker image, and performs a Wrangler dry-run only. It never deploys, provisions bindings, or changes secrets.
