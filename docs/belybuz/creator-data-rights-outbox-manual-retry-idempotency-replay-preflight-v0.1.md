# Manual retry idempotency and replay preflight v0.2

Pure idempotency/replay candidate validation. Exact own-data snapshots prevent caller getters from running. Prior records must have valid key/request fingerprints, recognized status and coherent creation/expiry chronology. Same-key conflicts, unexpired duplicates and completed replays fail closed.

The prior record is caller-supplied; this does not prove durable uniqueness or persistence and never schedules a retry.
