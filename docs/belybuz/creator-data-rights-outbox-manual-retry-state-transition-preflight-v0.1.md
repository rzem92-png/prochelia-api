# Manual retry state transition preflight v0.1

Validates an allowlisted state transition for a manual retry review request, including bounded transition timestamp, strict schema, actor role allowlist, and elevated role for queue-review candidacy. Direct execution/dispatch states are not present in the transition graph.

Actor identity and role claims are not authenticated; durable current state, optimistic concurrency, atomic writes, audit log and authorization enforcement are absent. It does not advance state or schedule retry.
