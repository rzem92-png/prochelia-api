# Manual retry approval quorum preflight v0.3

Pure candidate validation for a manual-retry review quorum. It snapshots exact own data descriptors, rejects accessors and unsafe schemas, and copies a dense native approval array without invoking caller getters. It checks unique reviewers, requester separation, explicit allowlisted role claims, matching dead-letter fingerprints, decision, quorum and request time bounds.

Allowed role claims are `rights_reviewer`, `rights_supervisor` and `compliance_officer`. They are metadata consistency inputs only: approver identity, authority, role and approval authenticity are not verified. No state is persisted, no retry is scheduled, and no dispatch or execution occurs.
