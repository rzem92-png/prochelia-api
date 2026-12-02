# Manual retry approval quorum preflight v0.2

Pure candidate validation for a manual-retry review quorum. It snapshots exact own data descriptors, rejects accessors and unsafe schemas, and copies a dense native approval array without invoking caller getters. It checks unique reviewers, requester separation, matching dead-letter fingerprints, decision, quorum and request time bounds.

Approver identity, authority, role and approval authenticity are not verified. No state is persisted, no retry is scheduled, and no dispatch or execution occurs.
