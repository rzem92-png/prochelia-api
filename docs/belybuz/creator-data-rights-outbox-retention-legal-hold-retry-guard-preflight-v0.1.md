# Retention/legal-hold retry guard preflight v0.1

Non-mutating candidate gate combining dead-letter retry review with retention and legal-hold metadata. Strict schemas, bounded chronology, exhausted-attempt requirement, retained-until future date, hold flag false, and manual retry-review disposition.

Retention source and legal-hold state are not authenticated or queried; hold false is an untrusted claim. No retry scheduling, mutation, dispatch, or execution. Must integrate with authoritative retention/legal hold source, immutable audit evidence, approval quorum, and atomic state transitions before operational use.
