# Approval freshness and revocation-claim preflight v0.2

Pure validation of a dense, descriptor-snapshotted approval set against a caller-supplied policy fingerprint, age limit, expiry and revocation-check timestamp. Root, policy, approval objects and array entries are copied from own data descriptors; accessors, sparse arrays and unsafe Proxy behavior fail closed without invoking getters.

Revocation and reviewer authority remain untrusted claims. No authority, mutation, retry or execution is granted.
