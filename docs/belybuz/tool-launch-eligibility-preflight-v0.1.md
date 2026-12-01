# BELYBUZ — Tool launch eligibility preflight v0.1

Pure, non-authorizing gate for a catalogue item that claims status `available`. It binds the tool, version, catalogue fingerprint, tenant/actor, current supplied identity and entitlement snapshots, release evidence, and reviewer separation. Statuses such as idea/spec/prototype/development/tests/security_review/staging/iteration/retired are not launchable. Private/internal items are excluded from this creator launch path.

Identity and entitlement freshness windows are explicit and capped at five minutes; release evidence freshness is capped at 24 hours. High/critical-risk tools require three distinct people across actor, approver, reviewer and second approver; all risks require approver/reviewer separation. The release evidence must report tests passed, security review approved, staging passed and release approval approved, and bind exact catalogue version/fingerprint.

A valid result is only `launch_review_candidate`. It does not authenticate snapshots, check live revocation, verify evidence authenticity, read entitlement storage, prove the catalogue status authoritative, launch the tool, mutate, or execute. All execution flags remain false. No routes, storage, agents, or deployments are wired.
