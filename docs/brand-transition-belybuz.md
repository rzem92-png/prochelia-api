# BELYBUZ brand transition — API

- Product-facing API strings and brand display metadata are updated to **BELYBUZ**.
- Finance export download filenames are now `belybuz-finance-<id>.html` and `belybuz-finance-<id>.csv`.
- Existing database key `brand_key='PROCHELIA'` is intentionally retained for compatibility. Stored rows are not modified.
- API cookie names, webhook headers, Worker names, repository names, D1/R2 names, route paths and compatibility-sensitive identifiers remain unchanged.
- Exact-head CI: Worker build and V7 regression workflow both succeeded.
- Legal/trademark clearance remains unverified. Draft only; no merge, deployment, database migration, or production change.
