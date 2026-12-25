"""Adversarial regression tests for canonical Home Services transition guards.

Runs only against disposable in-memory SQLite; this is not live D1 E2E proof.
"""
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations-preview-canonical"


def build_db():
    db = sqlite3.connect(":memory:")
    db.execute("PRAGMA foreign_keys = ON")
    for path in sorted(MIGRATIONS.glob("*.sql")):
        db.executescript(path.read_text(encoding="utf-8"))
    db.executemany(
        """INSERT INTO users (id, role, email, first_name, last_name, password_hash)
           VALUES (?, ?, ?, ?, ?, ?)""",
        [
            ("hs-owner", "gerante", "hs-owner@example.invalid", "Test", "Owner", "TEST_ONLY"),
            ("hs-client", "client", "hs-client@example.invalid", "Test", "Client", "TEST_ONLY"),
            ("hs-provider", "intervenant", "hs-provider@example.invalid", "Test", "Provider", "TEST_ONLY"),
        ],
    )
    db.execute(
        """INSERT INTO organizations (id, display_name, country_code, status, created_by_user_id)
           VALUES ('hs-org', 'Synthetic Home Services', 'FR', 'active', 'hs-owner')"""
    )
    db.executemany(
        """INSERT INTO organization_memberships
           (id, organization_id, user_id, role, status, invited_by_user_id, activated_at)
           VALUES (?, 'hs-org', ?, ?, 'active', 'hs-owner', CURRENT_TIMESTAMP)""",
        [
            ("hs-owner-membership", "hs-owner", "OWNER"),
            ("hs-client-membership", "hs-client", "CLIENT"),
            ("hs-provider-membership", "hs-provider", "PROVIDER"),
        ],
    )
    db.execute(
        """INSERT INTO home_service_requests
           (id, organization_id, client_user_id, service_code, status, idempotency_key)
           VALUES ('hs-request', 'hs-org', 'hs-client', 'HOME_CLEAN', 'SUBMITTED', 'hs-idem-1')"""
    )
    # Finalize fixture setup so each test can open its own explicit transaction.
    db.commit()
    return db


def prepare_issued_quote(db):
    db.execute(
        """UPDATE home_service_requests
           SET safety_review_status='CLEARED', safety_reviewed_by_user_id='hs-owner',
               status='QUALIFYING'
           WHERE organization_id='hs-org' AND id='hs-request' AND status='SUBMITTED'"""
    )
    db.execute(
        """INSERT INTO home_service_quotes
           (id, organization_id, request_id, version, total_amount_minor,
            provider_amount_minor, platform_fee_minor, status, valid_until,
            reviewed_by_user_id)
           VALUES ('hs-quote-race', 'hs-org', 'hs-request', 1, 1000, 900, 100,
                   'DRAFT', '2099-01-01T00:00:00Z', 'hs-owner')"""
    )
    db.execute(
        """UPDATE home_service_quotes SET status='ISSUED'
           WHERE organization_id='hs-org' AND id='hs-quote-race' AND status='DRAFT'"""
    )
    db.execute(
        """UPDATE home_service_requests SET status='QUOTED'
           WHERE organization_id='hs-org' AND id='hs-request' AND status='QUALIFYING'"""
    )



def prepare_disputable_request(db):
    # Drive a synthetic request through the canonical quote prerequisites.
    db.execute(
        """UPDATE home_service_requests SET status='QUALIFYING'
           WHERE organization_id='hs-org' AND id='hs-request' AND status='SUBMITTED'"""
    )
    db.execute(
        """UPDATE home_service_requests
           SET safety_review_status='CLEARED', safety_reviewed_by_user_id='hs-owner'
           WHERE organization_id='hs-org' AND id='hs-request'"""
    )
    db.execute(
        """INSERT INTO home_service_quotes
           (id, organization_id, request_id, version, total_amount_minor,
            provider_amount_minor, platform_fee_minor, status)
           VALUES ('hs-quote', 'hs-org', 'hs-request', 1, 1000, 900, 100, 'DRAFT')"""
    )
    db.execute(
        """UPDATE home_service_quotes
           SET status='ISSUED', reviewed_by_user_id='hs-owner'
           WHERE organization_id='hs-org' AND id='hs-quote' AND status='DRAFT'"""
    )
    db.execute(
        """UPDATE home_service_requests SET status='QUOTED'
           WHERE organization_id='hs-org' AND id='hs-request' AND status='QUALIFYING'"""
    )
    db.execute(
        """UPDATE home_service_quotes
           SET status='ACCEPTED', accepted_by_user_id='hs-client'
           WHERE organization_id='hs-org' AND id='hs-quote' AND status='ISSUED'"""
    )
    db.execute(
        """UPDATE home_service_requests SET status='ACCEPTED'
           WHERE organization_id='hs-org' AND id='hs-request' AND status='QUOTED'"""
    )
    # Commit the canonical precondition fixture before each test starts a transaction.
    db.commit()



def test_dispute_event_rejects_zero_row_parent_transition_and_rolls_back():
    db = build_db()
    prepare_disputable_request(db)
    db.execute("BEGIN")
    try:
        db.execute(
            """INSERT INTO home_service_disputes
               (id, organization_id, request_id, opened_by_user_id, category, status)
               VALUES ('hs-dispute-stale', 'hs-org', 'hs-request', 'hs-client', 'QUALITY', 'OPEN')"""
        )
        # Simulate a stale conditional UPDATE: zero rows changed.
        changed = db.execute(
            """UPDATE home_service_requests SET status='DISPUTED'
               WHERE organization_id='hs-org' AND id='hs-request' AND status='STALE'"""
        ).rowcount
        assert changed == 0
        # The canonical event guard must reject the event because the request
        # is not DISPUTED; caller rollback models the failed atomic operation.
        db.execute(
            """INSERT INTO home_service_events
               (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
               VALUES ('hs-event-stale', 'hs-org', 'hs-request', 'hs-client',
                       'DISPUTE_OPENED', '{"dispute_id":"hs-dispute-stale"}')"""
        )
        raise AssertionError("A dispute event must not follow a zero-row request transition.")
    except sqlite3.IntegrityError:
        db.rollback()
    assert db.execute(
        "SELECT COUNT(*) FROM home_service_disputes WHERE id='hs-dispute-stale'"
    ).fetchone()[0] == 0
    assert db.execute(
        "SELECT COUNT(*) FROM home_service_events WHERE id='hs-event-stale'"
    ).fetchone()[0] == 0
    assert db.execute(
        "SELECT status FROM home_service_requests WHERE id='hs-request'"
    ).fetchone()[0] == "ACCEPTED"


def test_dispute_investigating_event_rejects_zero_row_dispute_transition():
    db = build_db()
    prepare_disputable_request(db)
    db.execute("BEGIN")
    db.execute(
        """INSERT INTO home_service_disputes
           (id, organization_id, request_id, opened_by_user_id, category, status)
           VALUES ('hs-dispute', 'hs-org', 'hs-request', 'hs-client', 'QUALITY', 'OPEN')"""
    )
    changed = db.execute(
        """UPDATE home_service_requests SET status='DISPUTED'
           WHERE organization_id='hs-org' AND id='hs-request' AND status='ACCEPTED'"""
    ).rowcount
    assert changed == 1, "The canonical parent transition must move ACCEPTED -> DISPUTED."
    db.execute(
        """INSERT INTO home_service_events
           (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
           VALUES ('hs-opened-event', 'hs-org', 'hs-request', 'hs-client',
                   'DISPUTE_OPENED', '{"dispute_id":"hs-dispute"}')"""
    )
    db.commit()

    db.execute("BEGIN")
    try:
        changed = db.execute(
            """UPDATE home_service_disputes SET status='INVESTIGATING'
               WHERE organization_id='hs-org' AND id='hs-dispute' AND status='STALE'"""
        ).rowcount
        assert changed == 0
        db.execute(
            """INSERT INTO home_service_events
               (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
               VALUES ('hs-investigating-event', 'hs-org', 'hs-request', 'hs-owner',
                       'DISPUTE_INVESTIGATING', '{"dispute_id":"hs-dispute"}')"""
        )
        raise AssertionError("A dispute event must not follow a zero-row dispute transition.")
    except sqlite3.IntegrityError:
        db.rollback()
    assert db.execute(
        "SELECT status FROM home_service_disputes WHERE id='hs-dispute'"
    ).fetchone()[0] == "OPEN"
    assert db.execute(
        "SELECT COUNT(*) FROM home_service_events WHERE id='hs-investigating-event'"
    ).fetchone()[0] == 0


def test_duplicate_dispute_transition_event_is_rejected():
    db = build_db()
    prepare_disputable_request(db)
    db.execute("BEGIN")
    db.execute(
        """INSERT INTO home_service_disputes
           (id, organization_id, request_id, opened_by_user_id, category, status)
           VALUES ('hs-dispute', 'hs-org', 'hs-request', 'hs-client', 'QUALITY', 'OPEN')"""
    )
    changed = db.execute(
        """UPDATE home_service_requests SET status='DISPUTED'
           WHERE organization_id='hs-org' AND id='hs-request' AND status='ACCEPTED'"""
    ).rowcount
    assert changed == 1, "The canonical parent transition must move ACCEPTED -> DISPUTED."
    event = """INSERT INTO home_service_events
        (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
        VALUES (?, 'hs-org', 'hs-request', 'hs-client', 'DISPUTE_OPENED',
                '{"dispute_id":"hs-dispute"}')"""
    db.execute(event, ("hs-opened-event-1",))
    db.commit()
    try:
        db.execute(event, ("hs-opened-event-2",))
        raise AssertionError("A duplicate event for the same dispute transition must be rejected.")
    except sqlite3.IntegrityError:
        pass
    assert db.execute(
        "SELECT COUNT(*) FROM home_service_events WHERE event_type='DISPUTE_OPENED'"
    ).fetchone()[0] == 1


def test_quote_acceptance_guard_rejects_stale_parent_after_preflight_read():
    db = build_db()
    prepare_issued_quote(db)
    # This represents another serialized request changing the parent after
    # the handler's preflight SELECT but before its D1 batch begins.
    db.execute(
        """UPDATE home_service_requests SET status='CANCELLED'
           WHERE organization_id='hs-org' AND id='hs-request' AND status='QUOTED'"""
    )
    db.commit()
    try:
        db.execute(
            """UPDATE home_service_quotes
               SET status='ACCEPTED', accepted_by_user_id='hs-client'
               WHERE organization_id='hs-org' AND id='hs-quote-race' AND status='ISSUED'"""
        )
        raise AssertionError("Quote acceptance must reject a parent request no longer in QUOTED state.")
    except sqlite3.IntegrityError:
        pass
    assert db.execute(
        "SELECT status FROM home_service_quotes WHERE id='hs-quote-race'"
    ).fetchone()[0] == "ISSUED"
    assert db.execute(
        "SELECT status FROM home_service_requests WHERE id='hs-request'"
    ).fetchone()[0] == "CANCELLED"
    assert db.execute(
        "SELECT COUNT(*) FROM home_service_events WHERE event_type='QUOTE_ACCEPTED'"
    ).fetchone()[0] == 0


def insert_verified_provider_check_evidence(db, check_id, check_type):
    """Create a synthetic, in-memory-only verified evidence chain for a fixture.

    Scanner identity/attestation values below are TEST DATA. This does not call,
    emulate, or provide evidence of a deployed malware scanner.
    """
    intent_id = f"hs-intent-{check_id}"
    object_id = f"hs-object-{check_id}"
    object_key = f"quarantine/hs-org/{intent_id}/fixture.pdf"
    db.execute(
        """INSERT INTO home_service_evidence_intents
           (id, organization_id, request_id, subject_type, provider_user_id,
            provider_check_type, evidence_type, declared_mime, max_bytes,
            upload_token_hash, expires_at, created_by_user_id)
           VALUES (?, 'hs-org', 'hs-request', 'PROVIDER_CHECK', 'hs-provider',
                   ?, ?, 'application/pdf', 1024, ?, '2099-12-31T23:59:59Z',
                   'hs-owner')""",
        (intent_id, check_type, check_type, ("x" * 43)[:43-len(check_id)] + check_id),
    )
    db.execute(
        """INSERT INTO home_service_evidence_objects
           (id, organization_id, intent_id, object_key, byte_size, declared_mime)
           VALUES (?, 'hs-org', ?, ?, 128, 'application/pdf')""",
        (object_id, intent_id, object_key),
    )
    db.execute(
        """UPDATE home_service_evidence_intents
           SET status='UPLOADED', updated_by_user_id='hs-owner'
           WHERE organization_id='hs-org' AND id=? AND status='CREATED'""",
        (intent_id,),
    )
    db.execute(
        """UPDATE home_service_evidence_objects SET status='SCANNING'
           WHERE organization_id='hs-org' AND id=? AND status='QUARANTINED'""",
        (object_id,),
    )
    db.execute(
        """UPDATE home_service_evidence_intents
           SET status='SCANNING', updated_by_user_id='hs-owner'
           WHERE organization_id='hs-org' AND id=? AND status='UPLOADED'""",
        (intent_id,),
    )
    db.execute(
        """UPDATE home_service_evidence_objects
           SET status='VERIFIED', scan_status='CLEAN', scanned_at=CURRENT_TIMESTAMP,
               scanner_name='fixture-only', scanner_version='0-test',
               scanner_engine_version='0-test', scanner_signature_version='0-test',
               scanner_signature_updated_at=CURRENT_TIMESTAMP,
               scanner_attestation_sha256=lower(hex(randomblob(32))),
               sha256=lower(hex(randomblob(32))), detected_mime='application/pdf'
           WHERE organization_id='hs-org' AND id=? AND status='SCANNING'""",
        (object_id,),
    )
    db.execute(
        """UPDATE home_service_evidence_intents
           SET status='VERIFIED', updated_by_user_id='hs-owner'
           WHERE organization_id='hs-org' AND id=? AND status='SCANNING'""",
        (intent_id,),
    )
    return object_key


def prepare_scheduled_visit(db):
    prepare_disputable_request(db)
    checks = [
        ("hs-check-skill", "SKILL", "HOME_CLEAN", "PASS"),
        ("hs-check-insurance", "INSURANCE", "*", "PASS"),
        ("hs-check-identity", "IDENTITY", "*", "PASS"),
        ("hs-check-right-to-work", "RIGHT_TO_WORK", "*", "NOT_APPLICABLE"),
    ]
    for check_id, check_type, scope_code, outcome in checks:
        evidence_object_key = insert_verified_provider_check_evidence(
            db, check_id, check_type
        )
        db.execute(
            """INSERT INTO home_service_provider_checks
               (id, organization_id, provider_user_id, check_type, scope_code,
                outcome, evidence_object_key, checked_at, expires_at, reviewed_by_user_id)
               VALUES (?, 'hs-org', 'hs-provider', ?, ?, ?, ?, CURRENT_TIMESTAMP,
                       '2099-12-31', 'hs-owner')""",
            (check_id, check_type, scope_code, outcome, evidence_object_key),
        )
    db.execute(
        """INSERT INTO home_service_assignments
           (id, organization_id, request_id, quote_id, provider_user_id, status)
           VALUES ('hs-assignment', 'hs-org', 'hs-request', 'hs-quote',
                   'hs-provider', 'PROPOSED')"""
    )
    db.execute(
        """UPDATE home_service_assignments
           SET status='ACCEPTED', accepted_at=CURRENT_TIMESTAMP
           WHERE organization_id='hs-org' AND id='hs-assignment'
             AND status='PROPOSED'"""
    )
    db.execute(
        """UPDATE home_service_requests SET status='SCHEDULED'
           WHERE organization_id='hs-org' AND id='hs-request' AND status='ACCEPTED'"""
    )
    db.execute(
        """INSERT INTO home_service_visits
           (id, organization_id, request_id, assignment_id,
            scheduled_start_at, scheduled_end_at, status)
           VALUES ('hs-visit', 'hs-org', 'hs-request', 'hs-assignment',
                   '2099-01-01T10:00:00Z', '2099-01-01T11:00:00Z', 'SCHEDULED')"""
    )
    db.commit()


def insert_visit_event(db, event_type):
    db.execute(
        """INSERT INTO home_service_events
           (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
           VALUES (?, 'hs-org', 'hs-request', 'hs-provider', ?, ?)""",
        (f"event-{event_type.lower()}", event_type, '{"visit_id":"hs-visit"}'),
    )


def test_visit_transition_guard_rejects_skipping_provider_on_site():
    db = build_db()
    prepare_scheduled_visit(db)
    try:
        db.execute(
            """UPDATE home_service_visits SET status='IN_PROGRESS'
               WHERE organization_id='hs-org' AND id='hs-visit' AND status='SCHEDULED'"""
        )
        raise AssertionError("A visit must not skip SCHEDULED -> PROVIDER_ON_SITE.")
    except sqlite3.IntegrityError:
        pass
    assert db.execute(
        "SELECT status FROM home_service_visits WHERE id='hs-visit'"
    ).fetchone()[0] == "SCHEDULED"
    assert db.execute(
        "SELECT status FROM home_service_requests WHERE id='hs-request'"
    ).fetchone()[0] == "SCHEDULED"


def test_visit_completion_requires_canonical_visit_and_parent_states():
    db = build_db()
    prepare_scheduled_visit(db)

    changed = db.execute(
        """UPDATE home_service_visits SET status='PROVIDER_ON_SITE'
           WHERE organization_id='hs-org' AND id='hs-visit' AND status='SCHEDULED'"""
    ).rowcount
    assert changed == 1
    insert_visit_event(db, "VISIT_PROVIDER_ON_SITE")

    changed = db.execute(
        """UPDATE home_service_visits SET status='IN_PROGRESS', started_at=CURRENT_TIMESTAMP
           WHERE organization_id='hs-org' AND id='hs-visit' AND status='PROVIDER_ON_SITE'"""
    ).rowcount
    assert changed == 1
    changed = db.execute(
        """UPDATE home_service_requests SET status='IN_PROGRESS'
           WHERE organization_id='hs-org' AND id='hs-request' AND status='SCHEDULED'"""
    ).rowcount
    assert changed == 1
    insert_visit_event(db, "VISIT_IN_PROGRESS")

    changed = db.execute(
        """UPDATE home_service_visits SET status='COMPLETED', completed_at=CURRENT_TIMESTAMP
           WHERE organization_id='hs-org' AND id='hs-visit' AND status='IN_PROGRESS'"""
    ).rowcount
    assert changed == 1
    changed = db.execute(
        """UPDATE home_service_requests SET status='COMPLETED'
           WHERE organization_id='hs-org' AND id='hs-request' AND status='IN_PROGRESS'"""
    ).rowcount
    assert changed == 1
    insert_visit_event(db, "VISIT_COMPLETED")

    assert db.execute(
        "SELECT status FROM home_service_visits WHERE id='hs-visit'"
    ).fetchone()[0] == "COMPLETED"
    assert db.execute(
        "SELECT status FROM home_service_requests WHERE id='hs-request'"
    ).fetchone()[0] == "COMPLETED"
    assert db.execute(
        "SELECT COUNT(*) FROM home_service_events WHERE event_type IN "
        "('VISIT_PROVIDER_ON_SITE','VISIT_IN_PROGRESS','VISIT_COMPLETED')"
    ).fetchone()[0] == 3


def test_visit_cancellation_and_no_show_require_matching_parent_and_assignment_states():
    scenarios = [
        ("CANCELLED", "VISIT_CANCELLED"),
        ("NO_SHOW", "VISIT_NO_SHOW"),
    ]
    for visit_status, event_type in scenarios:
        db = build_db()
        prepare_scheduled_visit(db)
        changed = db.execute(
            """UPDATE home_service_visits SET status=?
               WHERE organization_id='hs-org' AND id='hs-visit' AND status='SCHEDULED'""",
            (visit_status,),
        ).rowcount
        assert changed == 1
        changed = db.execute(
            """UPDATE home_service_assignments SET status='CANCELLED'
               WHERE organization_id='hs-org' AND id='hs-assignment' AND status='ACCEPTED'"""
        ).rowcount
        assert changed == 1
        changed = db.execute(
            """UPDATE home_service_requests SET status='CANCELLED'
               WHERE organization_id='hs-org' AND id='hs-request' AND status='SCHEDULED'"""
        ).rowcount
        assert changed == 1
        insert_visit_event(db, event_type)
        assert db.execute(
            "SELECT status FROM home_service_visits WHERE id='hs-visit'"
        ).fetchone()[0] == visit_status
        assert db.execute(
            "SELECT status FROM home_service_assignments WHERE id='hs-assignment'"
        ).fetchone()[0] == "CANCELLED"
        assert db.execute(
            "SELECT status FROM home_service_requests WHERE id='hs-request'"
        ).fetchone()[0] == "CANCELLED"
        assert db.execute(
            "SELECT COUNT(*) FROM home_service_events WHERE event_type=?",
            (event_type,),
        ).fetchone()[0] == 1


def test_dispute_successful_lifecycle_and_duplicate_events():
    db = build_db()
    prepare_disputable_request(db)
    db.execute(
        """INSERT INTO home_service_disputes
           (id, organization_id, request_id, opened_by_user_id, category, status)
           VALUES ('hs-dispute-lifecycle', 'hs-org', 'hs-request', 'hs-client', 'QUALITY', 'OPEN')"""
    )
    changed = db.execute(
        """UPDATE home_service_requests SET status='DISPUTED'
           WHERE organization_id='hs-org' AND id='hs-request' AND status='ACCEPTED'"""
    ).rowcount
    assert changed == 1
    db.execute(
        """INSERT INTO home_service_events
           (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
           VALUES ('hs-dispute-opened-lifecycle', 'hs-org', 'hs-request', 'hs-client',
                   'DISPUTE_OPENED', '{"dispute_id":"hs-dispute-lifecycle"}')"""
    )

    transitions = [
        ("OPEN", "INVESTIGATING", "DISPUTE_INVESTIGATING"),
        ("INVESTIGATING", "RESOLVED", "DISPUTE_RESOLVED"),
        ("RESOLVED", "CLOSED", "DISPUTE_CLOSED"),
    ]
    for old_status, new_status, event_type in transitions:
        changed = db.execute(
            """UPDATE home_service_disputes SET status=?
               WHERE organization_id='hs-org' AND id='hs-dispute-lifecycle' AND status=?""",
            (new_status, old_status),
        ).rowcount
        assert changed == 1
        db.execute(
            """INSERT INTO home_service_events
               (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
               VALUES (?, 'hs-org', 'hs-request', 'hs-owner', ?, ?)""",
            (f"event-{event_type.lower()}", event_type,
             '{"dispute_id":"hs-dispute-lifecycle"}'),
        )
        try:
            db.execute(
                """INSERT INTO home_service_events
                   (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
                   VALUES (?, 'hs-org', 'hs-request', 'hs-owner', ?, ?)""",
                (f"duplicate-{event_type.lower()}", event_type,
                 '{"dispute_id":"hs-dispute-lifecycle"}'),
            )
            raise AssertionError(f"Duplicate {event_type} event must be rejected.")
        except sqlite3.IntegrityError:
            pass
        assert db.execute(
            "SELECT COUNT(*) FROM home_service_events WHERE event_type=?",
            (event_type,),
        ).fetchone()[0] == 1

    assert db.execute(
        "SELECT status FROM home_service_disputes WHERE id='hs-dispute-lifecycle'"
    ).fetchone()[0] == "CLOSED"
    assert db.execute(
        "SELECT status FROM home_service_requests WHERE id='hs-request'"
    ).fetchone()[0] == "DISPUTED"
    assert db.execute(
        """SELECT COUNT(*) FROM home_service_events
           WHERE event_type IN ('DISPUTE_OPENED','DISPUTE_INVESTIGATING',
                                'DISPUTE_RESOLVED','DISPUTE_CLOSED')"""
    ).fetchone()[0] == 4


if __name__ == "__main__":
    # This file is also invoked directly by migration-sql-tests.yml.
    # Explicitly execute every regression so a green workflow cannot result
    # from merely importing/defining test functions.
    tests = [
        test_dispute_event_rejects_zero_row_parent_transition_and_rolls_back,
        test_dispute_investigating_event_rejects_zero_row_dispute_transition,
        test_duplicate_dispute_transition_event_is_rejected,
        test_quote_acceptance_guard_rejects_stale_parent_after_preflight_read,
        test_visit_transition_guard_rejects_skipping_provider_on_site,
        test_visit_completion_requires_canonical_visit_and_parent_states,
        test_visit_cancellation_and_no_show_require_matching_parent_and_assignment_states,
        test_dispute_successful_lifecycle_and_duplicate_events,
    ]
    for test in tests:
        test()
        print(f"PASS: {test.__name__}")
    print(f"PASS: {len(tests)} Home Services transition guard regressions")
