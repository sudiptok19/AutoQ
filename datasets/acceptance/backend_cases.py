from concurrent.futures import ThreadPoolExecutor

import pytest

from database_guard import require_disposable_database

require_disposable_database()
from sqlalchemy import select, text

from app.db import models as m
from app.db.session import session_factory

from tests.test_chain_v2 import ev, set_chain_policy
from tests.test_dispatch import sealed, setup
from tests.test_offline_release_blockers import _waiting_on_locks, close, loaded_online, recover, settle
from tests.test_offline_scanner import GEN, snap, sync
from tests.test_packaging import released_lot
from tests.test_recall import _order

API = '/api/v1'

def depart(client, headers, shipment):
    return client.post(f'{API}/shipments/{shipment}/events', headers=headers, json={'type':'DEPARTED','location':'Test gate'})


def assert_no_departure(db, shipment_id):
    db.expire_all()
    assert db.scalar(select(m.MovementEvent.id).where(
        m.MovementEvent.shipment_id == shipment_id, m.MovementEvent.type == 'DEPARTED'
    )) is None


def hold_lock_then_queue(stmt, params, first, second):
    with session_factory()() as holder, ThreadPoolExecutor(2) as pool:
        holder.execute(text(stmt), params)
        try:
            a = pool.submit(first)
            _waiting_on_locks(1)
            b = pool.submit(second)
            _waiting_on_locks(2)
        finally:
            holder.commit()
        return a.result(timeout=40), b.result(timeout=40)

@pytest.mark.parametrize('settle_first', [True, False])
def test_settlement_and_close_both_commit_orders(client, auth, db, settle_first):
    *_, ship = loaded_online(client, auth, db)
    sid = snap(client, auth, ship['id']).json()['snapshot_id']
    assert_full_loads(db, ship['id'])
    auth('disp.kiran')
    calls = [lambda: settle(client, auth, sid), lambda: close(client, auth, ship['id'])]
    first, second = hold_lock_then_queue('SELECT id FROM shipments WHERE id=:k FOR UPDATE',
                                        {'k':ship['id']}, *(calls if settle_first else calls[::-1]))
    if settle_first:
        assert first.status_code == second.status_code == 200
    else:
        assert first.status_code == 409 and first.json()['error']['code'] == 'MANIFEST_NOT_RECONCILED', first.json()
        assert {b['code'] for b in first.json()['error']['details']['blockers']} == {'SNAPSHOT_UNSETTLED'}, first.json()
        assert second.status_code == 200, second.json()
        reply = close(client, auth, ship['id'])
        assert reply.status_code == 200, (first.json(), reply.json())

def closed_load(client, auth, db):
    *_, ship = loaded_online(client, auth, db)
    assert_full_loads(db, ship['id'])
    assert close(client, auth, ship['id']).status_code == 200
    unit = db.scalar(select(m.PackageItem.unit_id).join(m.Load, m.Load.package_id == m.PackageItem.package_id).where(m.Load.shipment_id == ship['id']).order_by(m.PackageItem.unit_id).limit(1))
    return ship['id'], unit

def recall_heat(client, headers):
    return client.post(f'{API}/recalls', headers=headers,
                       json={'scope':{'type':'HEAT','code':'H-7781'},'reason':'Disposable QA recall drill'})

@pytest.mark.parametrize('recall_first', [True,False])
def test_recall_and_departure_both_commit_orders(client, auth, db, recall_first):
    ship, unit = closed_load(client, auth, db)
    dispatcher, quality = auth('disp.kiran'), auth('qm.farhan')
    calls = [lambda: recall_heat(client, quality), lambda: depart(client, dispatcher, ship)]
    first, second = hold_lock_then_queue('SELECT id FROM units WHERE id=:k FOR UPDATE',
                                        {'k':unit}, *(calls if recall_first else calls[::-1]))
    if recall_first:
        assert first.status_code == 201 and first.json()['unit_counts']['loaded_not_departed'] > 0
        assert second.status_code == 409 and second.json()['error']['code'] == 'DEPARTURE_NOT_RECONCILED'
    else:
        assert first.status_code == 200
        if second.status_code == 409:
            assert second.json()['error']['code'] == 'SCOPE_CHANGED'
            second = recall_heat(client, quality)
        assert second.status_code == 201 and second.json()['unit_counts']['in_transit'] > 0
        assert {t['type'] for t in second.json()['segregation_tasks']} == {'IN_TRANSIT_RECALL'}

def test_departure_requires_a_nonempty_current_manifest(client, auth, db):
    ship, _ = closed_load(client, auth, db)
    quality, dispatcher = auth('qm.farhan'), auth('disp.kiran')
    recall = recall_heat(client, quality)
    assert recall.status_code == 201
    for task in recall.json()['segregation_tasks']:
        r = client.post(f"{API}/segregation-tasks/{task['id']}/complete", headers=quality, json={'reason':'Synthetic exercise: entire load returned to dock'})
        assert r.status_code == 200
    assert db.scalar(select(m.Load.id).where(m.Load.shipment_id == ship, m.Load.removed_at.is_(None))) is None
    result = depart(client, dispatcher, ship)
    assert result.status_code == 409, f'Empty load departure returned {result.status_code}'
    assert_no_departure(db, ship)

def test_refresh_keeps_requested_recovery_unsettled(client, auth, db):
    *_, ship = loaded_online(client, auth, db)
    sid = snap(client, auth, ship['id']).json()['snapshot_id']
    assert recover(client, auth, sid).json()['recovery_requested_at']
    result = client.get(f'{API}/offline/snapshot', params={'shipment_id':ship['id'],'device_id':'dev-a1','local_seq':0,'local_head':GEN,'pending':0}, headers=auth('disp.kiran'))
    assert result.status_code in (200, 403, 409)
    db.expire_all()
    assert db.get(m.OfflineSnapshot, sid).settlement is None

def test_sync_first_policy_lock_orders_floor_publication(client, auth, db, monkeypatch):
    from threading import Event
    from app.features.offline_scanner import service
    _, _, _, a, b, ship = setup(client, auth, db)
    sid = snap(client, auth, ship['id']).json()['snapshot_id']
    one = ev('dev-a1', 1, GEN, a['token'], ship['id'], 'PROVISIONAL_ACCEPT', snapshot_id=sid)
    two = ev('dev-a1', 2, one['hash'], b['token'], ship['id'], 'PROVISIONAL_ACCEPT', snapshot_id=sid)
    entered, release = Event(), Event()
    original = service._snapshot_reasons
    def pause(*args):
        entered.set()
        assert release.wait(15)
        return original(*args)
    def publish():
        with session_factory()() as writer:
            set_chain_policy(writer, 2, 2)
    monkeypatch.setattr(service, '_snapshot_reasons', pause)
    auth('disp.kiran')
    with ThreadPoolExecutor(2) as pool:
        f = pool.submit(sync, client, auth, 'dev-a1', sid, [one])
        try:
            assert entered.wait(10)
            p = pool.submit(publish)
            _waiting_on_locks(1)
        finally:
            release.set()
        assert f.result(timeout=20).json()['results'][0]['outcome'] == 'ACCEPTED'
        p.result(timeout=20)
    assert sync(client, auth, 'dev-a1', sid, [two]).json()['results'][0]['outcome'] == 'CONFLICT'


def test_ingress_preserves_explicit_null_distinction(client, auth, db):
    _, _, _, a, _, ship = setup(client, auth, db)
    assert snap(client, auth, ship["id"]).status_code == 200
    event = ev("dev-a1", 1, GEN, a["token"], ship["id"], "ONLINE", version=2)
    missing = {k: v for k, v in event.items() if k != "snapshot_id"}
    response = sync(client, auth, "dev-a1", None, [missing])
    assert response.status_code in (400, 409, 422) or response.json()["chain"]["ok"] is False
    assert db.get(m.Device, "dev-a1").last_seq == 0
    assert db.get(m.DeviceEvent, ("dev-a1", 1)) is None
    declared = sync(client, auth, "dev-a1", None, [event]).json()
    assert declared["chain"]["server_seq"] == 1
    assert declared["results"][0]["outcome"] == "BLOCKED"


def test_recovery_requires_reconciliation_type_evidence(client, auth, db):
    from app.core.storage import put_evidence
    from app.features.console_demo.synthetic import render

    *_, ship = loaded_online(client, auth, db)
    sid = snap(client, auth, ship['id']).json()['snapshot_id']
    requested = recover(client, auth, sid)
    assert requested.status_code == 200 and requested.json()['recovery_requested_at']
    qe_id = db.scalar(select(m.User.id).where(m.User.username == "qe.ananya"))
    sha = put_evidence(db, render("good", 39913), "image/jpeg", "SYNTHETIC_TEST", qe_id)
    db.commit()
    result = recover(client, auth, sid, evidence=[sha])
    assert result.status_code in (200, 400, 403, 409, 422), result.status_code
    db.expire_all()
    assert db.get(m.OfflineSnapshot, sid).settlement is None, 'Unrelated synthetic record settled recovery'


def test_policy_floor_cannot_be_lowered_after_cutover(client, auth, db):
    set_chain_policy(db, 2, 2)
    headers = auth("admin")
    current = client.get(f"{API}/policies", headers=headers).json()["settings"]
    current["offline"]["chain_min_version"] = 1
    rejected = client.put(f"{API}/policies", headers=headers, json=current)
    assert rejected.status_code in (400, 409, 422)
    assert client.get(f"{API}/policies", headers=headers).json()["settings"]["offline"]["chain_min_version"] == 2


def test_departure_rechecks_seal_age(client, auth, db):
    from datetime import datetime, UTC, timedelta
    from sqlalchemy import update
    ship, _ = closed_load(client, auth, db)
    pkg_ids = list(db.scalars(select(m.Load.package_id).where(m.Load.shipment_id == ship)))
    db.execute(update(m.SealCheck).where(m.SealCheck.package_id.in_(pkg_ids),m.SealCheck.kind=='RECHECK').values(created_at=datetime.now(UTC)-timedelta(days=2)))
    db.execute(update(m.SealCheck).where(m.SealCheck.package_id.in_(pkg_ids),m.SealCheck.kind=='ENROLL').values(created_at=datetime.now(UTC)-timedelta(days=3)))
    db.commit()
    r = depart(client, auth('disp.kiran'), ship)
    assert r.status_code == 409, f'Stale seal departure returned {r.status_code}'
    assert_no_departure(db, ship)

def test_superseded_snapshot_conflicts_on_first_receipt(client, auth, db):
    _, _, _, a, _, ship = setup(client, auth, db)
    sid = snap(client, auth, ship['id']).json()['snapshot_id']
    one = ev('dev-a1', 1, GEN, a['token'], ship['id'], 'PROVISIONAL_ACCEPT', version=2, snapshot_id=sid)
    assert client.get(f'{API}/offline/snapshot', params={'shipment_id':ship['id'],'device_id':'dev-a1','local_seq':0,'local_head':GEN,'pending':0}, headers=auth('disp.kiran')).status_code == 200
    assert db.get(m.OfflineSnapshot, sid).settlement == 'SUPERSEDED'
    result = sync(client, auth, 'dev-a1', None, [one]).json()['results'][0]
    assert result['outcome'] == 'CONFLICT' and 'SNAPSHOT_SETTLED' in result['note'] and result['segregation_task_id']
    assert db.scalar(select(m.Load.id)) is None

def test_sync_request_is_bounded_before_advancing_checkpoint(client, auth, db):
    _, _, _, a, _, ship = setup(client, auth, db)
    sid = snap(client, auth, ship['id']).json()['snapshot_id']
    e = ev('dev-a1', 1, GEN, a['token'], ship['id'], 'PROVISIONAL_ACCEPT', version=2, snapshot_id=sid)
    assert sync(client, auth, 'dev-a1', None, [e] * 501).status_code == 422
    assert db.get(m.Device, 'dev-a1').last_seq == 0 and db.scalar(select(m.DeviceEvent.seq)) is None


def test_cross_shipment_snapshot_claim_stays_unvalidated(client, auth, db):
    _, _, order, a, _, ship = setup(client, auth, db)
    second = client.post(f'{API}/shipments', headers=auth('disp.kiran'),
        json={'order_id':order['id'],'vehicle_no':'ISOLATED-B','dock':'Test dock'}).json()
    sid = snap(client, auth, second['id']).json()['snapshot_id']
    one = ev('dev-a1', 1, GEN, a['token'], ship['id'], 'PROVISIONAL_ACCEPT', version=2, snapshot_id=sid)
    result = sync(client, auth, 'dev-a1', None, [one]).json()['results'][0]
    assert result['outcome'] == 'CONFLICT' and result['segregation_task_id']
    stored = db.get(m.DeviceEvent, ('dev-a1', 1))
    assert stored.claimed_snapshot_id == sid and stored.snapshot_id is None

def test_alert_must_reference_the_target_spc_inspection(client, auth, db):
    from app.features.alerts.service import raise_alert
    from app.features.console_demo.synthetic import render
    from tests.test_inspection_passports import lot_with_units
    _, units, _ = lot_with_units(client, auth, db, n=4)
    accepted = client.post(f'{API}/inspections', headers=auth('op.ravi'),
        data={'unit_id':units[0]['id'],'evidence_source':'SYNTHETIC_TEST'},
        files={'image':('synthetic.jpg',render('good',1),'image/jpeg')})
    assert accepted.status_code in (200,201)
    alert_id = raise_alert(db, type='QUARANTINE', severity='HIGH', entity_type='UNIT', entity_id=units[1]['id'], reason_codes=['QUARANTINED'], details={}, dedupe_key='verify-unrelated-alert')
    db.commit()
    result = client.post(f'{API}/spc-reviews', headers=auth('qe.ananya'),
        json={'inspection_id':accepted.json()['id'],'alert_id':alert_id})
    assert result.status_code in (400, 409, 422), f'Unrelated alert link returned {result.status_code}'


def assert_full_loads(db, shipment_id):
    from sqlalchemy import func
    loads, units = db.execute(select(func.count(m.Load.id), func.coalesce(func.sum(m.Load.unit_count), 0)).where(
        m.Load.shipment_id == shipment_id, m.Load.removed_at.is_(None)
    )).one()
    shipment = db.get(m.Shipment, shipment_id)
    expected = db.get(m.Order, shipment.order_id).qty_units
    if (loads, units) != (2, expected):
        scan_details = db.execute(select(m.Scan.decision, m.Scan.reasons).where(m.Scan.shipment_id == shipment_id)).all()
        pytest.fail(f"Fixture failed before the race: loads={loads}, units={units}/{expected}, scan decisions={scan_details}")

def test_original_recall_fixture_reports_the_gate(client, auth, db):
    c, units, _, _ = released_lot(client, auth, db)
    order = _order(client, auth, db, c["part"]["id"], "SO-RACE", 4)
    pkg = sealed(client, auth, order["id"], [u["id"] for u in units[:4]], seed=70)
    ship = client.post(f"{API}/shipments", headers=auth("disp.kiran"), json={
        "order_id": order["id"], "vehicle_no": "WB-race-ship", "dock": "Dock 3",
    })
    assert ship.status_code == 201, ship.json()
    scan = client.post(f"{API}/shipments/{ship.json()['id']}/scans", headers=auth("disp.kiran"), json={
        "token": pkg["token"], "client_event_id": "race-ship",
    })
    assert scan.status_code in (200, 201), scan.json()
    result = scan.json()
    assert result["decision"] == "ACCEPTED", {"reasons": result["reasons"], "checks": result["checks"]}


def test_legacy_drain_while_writer_is_v2_cannot_authorize_load(client, auth, db):
    _, _, _, a, _, ship = setup(client, auth, db)
    sid = snap(client, auth, ship["id"]).json()["snapshot_id"]
    set_chain_policy(db, 2, 1)
    queued = ev("dev-a1", 1, GEN, a["token"], ship["id"], "PROVISIONAL_ACCEPT", snapshot_id=sid)
    result = sync(client, auth, "dev-a1", sid, [queued]).json()
    assert result["chain"]["server_seq"] == 1
    assert result["results"][0]["outcome"] == "CONFLICT"
    assert result["results"][0]["segregation_task_id"]
    assert db.scalar(select(m.Load.id)) is None


def recovery_sessions(client, auth, db):
    _, _, order, _, _, ship = loaded_online(client, auth, db)
    second = client.post(
        f"{API}/shipments", headers=auth("disp.kiran"),
        json={"order_id": order["id"], "vehicle_no": "ISOLATED-R2", "dock": "Test dock B"},
    )
    assert second.status_code == 201, second.json()
    sessions = []
    for current, device in ((ship, "dev-a1"), (second.json(), "dev-b2")):
        issued = snap(client, auth, current["id"], device=device)
        assert issued.status_code == 200, issued.json()
        sid = issued.json()["snapshot_id"]
        pending = recover(client, auth, sid)
        assert pending.status_code == 200 and pending.json()["settlement"] is None
        assert pending.json()["recovery_task_id"]
        sessions.append((current, sid, pending.json()["recovery_task_id"]))
    return sessions


def review_record_bytes(summary):
    from io import BytesIO
    from reportlab.pdfgen.canvas import Canvas

    stream = BytesIO()
    page = Canvas(stream, invariant=1)
    page.drawString(60, 750, "SYNTHETIC TEST RECORD")
    page.drawString(60, 720, summary)
    page.save()
    return stream.getvalue()


def upload_review_record(client, auth, summary, *, uploader="qe.ananya", purpose="REVIEW_RECORD"):
    response = client.post(
        f"{API}/evidence", headers=auth(uploader),
        files={"file": ("test-record.pdf", review_record_bytes(summary), "application/pdf")},
        data={"purpose": purpose},
    )
    assert response.status_code in (200, 201), response.json()
    return response.json()["sha256"]


def attach_recovery(client, auth, sid, data, counted, who="qe.ananya"):
    import json

    return client.post(
        f"{API}/offline/snapshots/{sid}/recovery-record", headers=auth(who),
        files={"file": ("recount.pdf", data, "application/pdf")},
        data={"disposition": "MATCHES_MANIFEST", "counted_packages": json.dumps(counted),
              "locations": '["TRUCK","STAGING_LANE"]'},
    )


def manifest_labels(db, shipment_id):
    return sorted(db.scalars(select(m.Package.label).join(m.Load, m.Load.package_id == m.Package.id)
                             .where(m.Load.shipment_id == shipment_id, m.Load.removed_at.is_(None))))


def assert_recovery_blocked(client, auth, db, session):
    ship, sid, task = session
    db.expire_all()
    assert db.get(m.OfflineSnapshot, sid).settled_at is None
    assert db.get(m.SegregationTask, task).status == "OPEN"
    reply = close(client, auth, ship["id"])
    assert reply.status_code == 409
    codes = {x["code"] for x in reply.json()["error"]["details"]["blockers"]}
    assert {"SNAPSHOT_UNSETTLED", "PHYSICAL_TASK_OPEN"} <= codes


@pytest.mark.parametrize("uploader", ["qe.ananya", "qm.farhan"])
def test_r2_unrelated_qualifying_upload_does_not_settle_recovery(client, auth, db, uploader):
    (_, sid, task_id), _ = recovery_sessions(client, auth, db)
    sha = upload_review_record(
        client, auth, "Unrelated supplier meeting minutes", uploader=uploader, purpose="SUPPLIER_DOCUMENT",
    )
    result = recover(client, auth, sid, evidence=[sha])
    db.expire_all()
    assert db.get(m.OfflineSnapshot, sid).settled_at is None, f"Unrelated record settled recovery ({result.status_code})"
    assert db.get(m.SegregationTask, task_id).status == "OPEN"


def test_r2_record_for_other_shipment_cannot_settle_recovery(client, auth, db):
    from datetime import timedelta
    import time
    from sqlalchemy import func

    (ship_a, sid_a, task_a), (ship_b, sid_b, task_b) = recovery_sessions(client, auth, db)
    latest_request = max(db.get(m.OfflineSnapshot, sid).recovery_requested_at for sid in (sid_a, sid_b))
    # Compare the database clock with both request timestamps before uploading. An older record would
    # be rejected by the time check alone and would reveal nothing about shipment association.
    deadline = time.monotonic() + 10
    while db.scalar(select(func.clock_timestamp())) <= latest_request + timedelta(milliseconds=100):
        if time.monotonic() >= deadline:
            pytest.fail("Database and API clocks did not converge for the evidence fixture")
        time.sleep(0.05)
    sha = upload_review_record(client, auth, f"Recount for {ship_a['code']} {sid_a} task {task_a}")
    assert db.get(m.Evidence, sha).created_at >= latest_request
    assert ship_a["id"] != ship_b["id"]
    rejected = recover(client, auth, sid_b, evidence=[sha])
    db.expire_all()
    assert db.get(m.OfflineSnapshot, sid_b).settled_at is None, f"Other shipment settled ({rejected.status_code})"
    assert db.get(m.SegregationTask, task_b).status == "OPEN"


@pytest.mark.parametrize("serialize_install", [True, False], ids=["db-claim", "blob-race"])
def test_r2_same_record_has_one_concurrent_consumer(client, auth, db, monkeypatch, serialize_install):
    import hashlib
    from threading import Event, Lock
    from app.features.offline_scanner import service

    sessions = recovery_sessions(client, auth, db)
    data = review_record_bytes("Concurrent duplicate attachment in an isolated recovery drill")
    expected = hashlib.sha256(data).hexdigest()
    counts = [manifest_labels(db, ship["id"]) for ship, _, _ in sessions]
    auth("qe.ananya")
    monkeypatch.setattr(client._transport, "raise_server_exceptions", False)
    reached, release, first_installed = Event(), Event(), Event()
    lock = Lock()
    calls = 0
    original = service.put_evidence

    def pause_before_store(*args, **kwargs):
        nonlocal calls
        with lock:
            calls += 1
            turn = calls
            if turn == 2:
                reached.set()
        if not release.wait(20):
            raise RuntimeError("Timed out releasing the independent recovery uploads")
        # In db-claim, both endpoints pass their initial digest lookup. Install the identical blob
        # once before the second caller enters storage, isolating PostgreSQL's claim arbitration.
        if serialize_install and turn == 2 and not first_installed.wait(20):
            raise RuntimeError("Timed out awaiting the first blob installation")
        result = original(*args, **kwargs)
        if turn == 1:
            first_installed.set()
        return result

    if not serialize_install:
        from app.core import storage
        from pathlib import Path

        peer_at_install, made_readonly = Event(), Event()
        installs = 0
        replace, chmod = storage.os.replace, storage.os.chmod

        def order_replacement(src, dst, *args, **kwargs):
            nonlocal installs
            if Path(dst).name == expected:
                with lock:
                    installs += 1
                    turn = installs
                if turn == 1:
                    peer_at_install.wait(4)
                else:
                    peer_at_install.set()
                    if not made_readonly.wait(15):
                        raise RuntimeError("Timed out waiting for the first evidence file to become read-only")
            return replace(src, dst, *args, **kwargs)

        def signal_readonly(path, mode, *args, **kwargs):
            result = chmod(path, mode, *args, **kwargs)
            if Path(path).name == expected and mode == 0o444:
                made_readonly.set()
            return result

        monkeypatch.setattr(storage.os, "replace", order_replacement)
        monkeypatch.setattr(storage.os, "chmod", signal_readonly)

    monkeypatch.setattr(service, "put_evidence", pause_before_store)
    with ThreadPoolExecutor(2) as pool:
        pending = [pool.submit(attach_recovery, client, auth, sid, data, count)
                   for (_, sid, _), count in zip(sessions, counts)]
        try:
            reached.wait(4)  # A serialized implementation may admit only one writer to the hook.
        finally:
            release.set()
        replies = [future.result(timeout=30) for future in pending]
    assert sorted(reply.status_code for reply in replies) == [200, 422]
    winner = next(i for i, reply in enumerate(replies) if reply.status_code == 200)
    ship, sid, task = sessions[winner]
    db.expire_all()
    row = db.get(m.RecoveryRecord, expected)
    assert (row.shipment_id, row.snapshot_id, row.task_id) == (ship["id"], sid, task)
    assert db.get(m.SegregationTask, task).status == "COMPLETED"
    assert replies[1 - winner].json()["error"]["code"] == "EVIDENCE_NOT_LINKED"
    assert_recovery_blocked(client, auth, db, sessions[1 - winner])


def test_r2_two_step_recovery_and_sequential_reuse(client, auth, db):
    import hashlib

    first, second = recovery_sessions(client, auth, db)
    ship, sid, task = first
    data = review_record_bytes(f"Recount for {ship['code']} {sid} task {task}")
    sha = hashlib.sha256(data).hexdigest()
    counted = manifest_labels(db, ship["id"])
    assert counted
    assert_recovery_blocked(client, auth, db, first)
    result = attach_recovery(client, auth, sid, data, counted)
    assert result.status_code == 200 and result.json()["settlement"] == "RECOVERED", result.json()
    assert result.json()["recovery_evidence"][0]["sha256"] == sha
    row = db.get(m.RecoveryRecord, sha)
    assert (row.snapshot_id, row.shipment_id, row.task_id) == (sid, ship["id"], task)
    assert row.manifest == row.counted_scope["packages"] == counted
    assert row.counted_scope["locations"] == ["STAGING_LANE", "TRUCK"]
    assert row.attested_by == db.scalar(select(m.User.id).where(m.User.username == "qe.ananya"))
    assert db.get(m.SegregationTask, task).status == "COMPLETED"
    reused = attach_recovery(client, auth, second[1], data, manifest_labels(db, second[0]["id"]))
    assert reused.status_code == 422 and reused.json()["error"]["code"] == "EVIDENCE_NOT_LINKED"
    assert_recovery_blocked(client, auth, db, second)
    assert close(client, auth, ship["id"]).status_code == 200


def test_r2_fresh_truck_recheck_allows_one_departure(client, auth, db):
    from datetime import datetime, UTC, timedelta
    from sqlalchemy import func, update
    from tests.test_dispatch import scan
    from tests.test_packaging import check

    *_, a, b, shipment = setup(client, auth, db)
    ship = shipment["id"]
    packages = [(a["id"], 1), (b["id"], 11)]
    pkg_ids = [pkg_id for pkg_id, _ in packages]
    # The fixture models an initial load with known fresh checks, then ages those checks below.
    # Order the already-recorded fixture checks explicitly so their DB timestamps cannot overlap.
    now = db.scalar(select(func.clock_timestamp()))
    for kind, minutes in (("ENROLL", 4), ("RECHECK", 2)):
        db.execute(update(m.SealCheck).where(m.SealCheck.package_id.in_(pkg_ids), m.SealCheck.kind == kind)
                   .values(created_at=now - timedelta(minutes=minutes)))
    db.commit()
    for index, pkg in enumerate((a, b), start=1):
        receipt = scan(client, auth, ship, pkg["token"], f"fixture-loaded-{index}")
        assert receipt.status_code == 200 and receipt.json()["decision"] == "ACCEPTED", receipt.json()
    assert_full_loads(db, ship)
    assert close(client, auth, ship).status_code == 200
    for kind, days in (("ENROLL", 3), ("RECHECK", 2)):
        db.execute(update(m.SealCheck).where(m.SealCheck.package_id.in_(pkg_ids), m.SealCheck.kind == kind)
                   .values(created_at=datetime.now(UTC) - timedelta(days=days)))
    db.commit()
    blocked = depart(client, auth("disp.kiran"), ship)
    assert blocked.status_code == 409
    assert {b["code"] for b in blocked.json()["error"]["details"]["blockers"]} == {"SEAL_RECHECK_EXPIRED"}
    assert_no_departure(db, ship)
    for pkg_id, seed in packages:
        result = check(client, auth, pkg_id, "intact", seed)
        assert result.status_code in (200, 201) and result.json()["result"] == "INTACT", result.json()
    released = depart(client, auth("disp.kiran"), ship)
    assert released.status_code == 200 and len(released.json()["manifest_sha256"]) == 64, released.json()
    assert depart(client, auth("disp.kiran"), ship).status_code == 409


def test_r2_competing_online_scan_is_not_adopted_by_offline_reconciliation(client, auth, db, monkeypatch):
    from threading import Event
    from tests.test_dispatch import scan
    from app.features.offline_scanner import service

    _, _, _, pkg, _, ship = setup(client, auth, db)
    sid = snap(client, auth, ship["id"]).json()["snapshot_id"]
    assert settle(client, auth, sid).status_code == 200
    capture = ev("dev-a1", 1, GEN, pkg["token"], ship["id"], "PROVISIONAL_ACCEPT", version=2, snapshot_id=sid)
    reached, release = Event(), Event()
    original = service._snapshot_reasons

    def pause_after_provenance_read(*args):
        reached.set()
        if not release.wait(15):
            raise RuntimeError("Timed out waiting for the online scan")
        return original(*args)

    monkeypatch.setattr(service, "_snapshot_reasons", pause_after_provenance_read)
    auth("disp.kiran")
    with ThreadPoolExecutor(1) as pool:
        pending = pool.submit(sync, client, auth, "dev-a1", None, [capture])
        try:
            assert reached.wait(10)
            online = scan(client, auth, ship["id"], pkg["token"], capture["client_event_id"])
            assert online.status_code == 200 and online.json()["decision"] == "ACCEPTED", online.json()
        finally:
            release.set()
        reconciled = pending.result(timeout=20).json()["results"][0]
    assert reconciled["outcome"] == "CONFLICT" and reconciled["segregation_task_id"], reconciled
    db.expire_all()
    assert db.get(m.DeviceEvent, ("dev-a1", 1)).scan_id is None
    loads = db.scalars(select(m.Load).where(m.Load.shipment_id == ship["id"], m.Load.removed_at.is_(None))).all()
    assert len(loads) == 1 and loads[0].accepted_scan_id == online.json()["scan_id"]


def test_r2_online_cannot_adopt_the_offline_scan_that_won_first(client, auth, db, monkeypatch):
    from threading import Event
    from app.features.dispatch import service
    from tests.test_dispatch import scan

    _, _, _, pkg, _, ship = setup(client, auth, db)
    sid = snap(client, auth, ship["id"]).json()["snapshot_id"]
    capture = ev("dev-a1", 1, GEN, pkg["token"], ship["id"], "PROVISIONAL_ACCEPT", version=2, snapshot_id=sid)
    reached, release = Event(), Event()
    original = service.evaluate

    def pause_first_gate(*args):
        if not reached.is_set():
            reached.set()
            if not release.wait(15):
                raise RuntimeError("Timed out waiting for the offline scan")
        return original(*args)

    monkeypatch.setattr(service, "evaluate", pause_first_gate)
    auth("disp.kiran")
    with ThreadPoolExecutor(1) as pool:
        pending = pool.submit(scan, client, auth, ship["id"], pkg["token"], capture["client_event_id"])
        try:
            assert reached.wait(10)
            first = sync(client, auth, "dev-a1", None, [capture]).json()["results"][0]
            assert first["outcome"] == "ACCEPTED", first
        finally:
            release.set()
        competing = pending.result(timeout=20)
    assert competing.status_code == 409, "A separate online request must not inherit the offline scan"


def test_r2_late_conflict_after_departure_gets_in_transit_instruction(client, auth, db, monkeypatch):
    from app.features.offline_scanner import service
    from tests.test_offline_release_blockers import _race

    captures = []
    apply_event = service._apply

    def record_submission(principal, device_id, event):
        captures.append((device_id, dict(event)))
        return apply_event(principal, device_id, event)

    monkeypatch.setattr(service, "_apply", record_submission)
    out, ship = _race(client, auth, db, first="depart")
    assert out["depart"].status_code == 200 and ship.status == "IN_TRANSIT"
    conflict = out["sync"].json()["results"][0]
    assert conflict["outcome"] == "CONFLICT" and conflict["segregation_task_id"]
    task = db.get(m.SegregationTask, conflict["segregation_task_id"])
    assert task.shipment_id == ship.id
    device_id, event = captures[0]
    replay = sync(client, auth, device_id, None, [event]).json()["results"][0]
    assert replay["segregation_task_id"] == task.id and replay["note"] == conflict["note"]
    assert task.consignee_action.get("action") and "physically unload" not in task.reason.lower(), task.reason


def test_r2_replay_preserves_pre_r2_v1_effective_batch_claim(client, auth, db):
    from datetime import datetime

    _, _, _, pkg, _, ship = setup(client, auth, db)
    sid = snap(client, auth, ship["id"]).json()["snapshot_id"]
    original_wire = ev("dev-a1", 1, GEN, pkg["token"], ship["id"], "ONLINE", snapshot_id=None)
    original_wire["snapshot_id"] = None
    online = client.post(
        f"{API}/shipments/{ship['id']}/scans", headers=auth("disp.kiran"),
        json={"token": pkg["token"], "client_event_id": original_wire["client_event_id"], "device_id": "dev-a1"},
    ).json()
    assert online["decision"] == "ACCEPTED"
    dev = db.get(m.Device, "dev-a1")
    # Seed the durable history that 0010 would backfill, rather than authoring a new exact claim.
    # This is a fresh test database. The historical row and its checkpoint are created atomically.
    db.add(m.DeviceEvent(
        device_id=dev.id, seq=1, client_event_id=original_wire["client_event_id"],
        prev_hash=GEN, hash=original_wire["hash"], chain_version=1, local_decision="ONLINE",
        scanned_at=datetime.fromisoformat(original_wire["scanned_at"]), operator_id=dev.operator_id,
        scan_id=online["scan_id"], outcome="DUPLICATE", snapshot_id=sid,
        claimed_snapshot_id=sid, claim_recorded=True, claim_exact=False,
    ))
    dev.last_seq, dev.head_hash = 1, original_wire["hash"]
    db.commit()
    response = sync(client, auth, "dev-a1", sid, [original_wire])
    assert response.status_code == 200, response.json()
    old = response.json()["results"][0]
    assert old["outcome"] == "DUPLICATE" and old["original_outcome"] == "ACCEPTED"
    assert old["scan"]["scan_id"] == online["scan_id"]

    # The same substitution must fail for a new v1 row, even when the batch carries the same snapshot.
    exact = ev("dev-a1", 2, original_wire["hash"], pkg["token"], ship["id"], "ONLINE", snapshot_id=sid)
    assert sync(client, auth, "dev-a1", sid, [exact]).status_code == 200
    db.expire_all()
    assert db.get(m.DeviceEvent, (dev.id, 2)).claim_exact is True
    changed = sync(client, auth, "dev-a1", sid, [{**exact, "snapshot_id": None}])
    assert changed.status_code == 409 and changed.json()["error"]["code"] == "EVENT_CONTENT_CHANGED"
    assert sync(client, auth, "dev-a1", sid, [exact]).json()["chain"]["server_seq"] == 2


def test_r2_losing_both_online_and_first_sync_replies_preserves_decision(client, auth, db):
    _, _, _, pkg, _, ship = setup(client, auth, db)
    assert snap(client, auth, ship["id"]).status_code == 200
    capture = ev("dev-a1", 1, GEN, pkg["token"], ship["id"], "ONLINE", version=2)
    online = client.post(
        f"{API}/shipments/{ship['id']}/scans", headers=auth("disp.kiran"),
        json={"token": pkg["token"], "client_event_id": capture["client_event_id"], "device_id": "dev-a1"},
    ).json()
    assert online["decision"] == "ACCEPTED"
    for _ in range(2):
        result = sync(client, auth, "dev-a1", None, [capture]).json()["results"][0]
        assert result["outcome"] == "DUPLICATE" and result["original_outcome"] == "ACCEPTED", result["original_outcome"]
        assert result["scan"]["scan_id"] == online["scan_id"]


def test_r2_writer_switch_keeps_preexisting_v1_acceptance_replayable(client, auth, db):
    _, _, _, pkg, _, ship = setup(client, auth, db)
    sid = snap(client, auth, ship["id"]).json()["snapshot_id"]
    queued = ev("dev-a1", 1, GEN, pkg["token"], ship["id"], "PROVISIONAL_ACCEPT", snapshot_id=sid)
    first = sync(client, auth, "dev-a1", None, [queued]).json()["results"][0]
    assert first["outcome"] == "ACCEPTED"
    set_chain_policy(db, 2, 2)
    replay = sync(client, auth, "dev-a1", None, [queued]).json()["results"][0]
    assert replay["outcome"] == "DUPLICATE" and replay["original_outcome"] == "ACCEPTED"
    assert replay["scan"]["scan_id"] == first["scan"]["scan_id"]



def test_final45_generic_upload_winning_the_digest_does_not_settle_recovery(client, auth, db, monkeypatch):
    from threading import Event
    from app.features.offline_scanner import service

    first, _ = recovery_sessions(client, auth, db)
    ship, sid, _ = first
    data = review_record_bytes("Isolated attestation raced by a generic upload")
    counted = manifest_labels(db, ship["id"])
    reached, release = Event(), Event()
    original = service.put_evidence

    def pause_before_store(*args, **kwargs):
        reached.set()
        if not release.wait(20):
            raise RuntimeError("Timed out waiting for the generic upload")
        return original(*args, **kwargs)

    monkeypatch.setattr(service, "put_evidence", pause_before_store)
    auth("qe.ananya")
    with ThreadPoolExecutor(1) as pool:
        pending = pool.submit(attach_recovery, client, auth, sid, data, counted)
        try:
            assert reached.wait(10)
            generic = client.post(
                f"{API}/evidence", headers=auth("qm.farhan"),
                files={"file": ("qa-record.pdf", data, "application/pdf")},
                data={"purpose": "OTHER"},
            )
            assert generic.status_code in (200, 201), generic.json()
        finally:
            release.set()
        response = pending.result(timeout=30)
    assert response.status_code == 422, f"Recovery returned HTTP {response.status_code} after generic evidence won"
    assert response.json()["error"]["code"] == "EVIDENCE_NOT_LINKED"
    assert db.get(m.RecoveryRecord, generic.json()["sha256"]) is None
    assert_recovery_blocked(client, auth, db, first)


def test_final45_dedicated_record_rejects_other_shipments_manifest(client, auth, db):
    first, second = recovery_sessions(client, auth, db)
    counted = manifest_labels(db, first[0]["id"])
    assert counted and counted != manifest_labels(db, second[0]["id"])
    response = attach_recovery(
        client, auth, second[1], review_record_bytes("Recount prepared for the first shipment"), counted,
    )
    assert response.status_code == 422 and response.json()["error"]["code"] == "COUNT_MISMATCH"
    assert response.json()["error"]["details"]["task_id"] == second[2]
    assert_recovery_blocked(client, auth, db, second)


def test_final45_record_for_one_task_cannot_settle_another_task_on_same_shipment(client, auth, db):
    first, _ = recovery_sessions(client, auth, db)
    ship, sid, task = first
    second = snap(client, auth, ship["id"], device="dev-c3").json()["snapshot_id"]
    requested = recover(client, auth, second).json()
    assert requested["recovery_task_id"] != task
    counted = manifest_labels(db, ship["id"])
    data = review_record_bytes("Recount for the first task only")
    assert attach_recovery(client, auth, sid, data, counted).status_code == 200
    reused = attach_recovery(client, auth, second, data, counted)
    assert reused.status_code == 422 and reused.json()["error"]["code"] == "EVIDENCE_NOT_LINKED"
    assert_recovery_blocked(client, auth, db, (ship, second, requested["recovery_task_id"]))


def test_final45_missing_manifested_crate_blocks_authoritative_departure(client, auth, db):
    import json

    first, _ = recovery_sessions(client, auth, db)
    ship, sid, _ = first
    counted = manifest_labels(db, ship["id"])
    assert len(counted) == 2
    receipt = client.post(
        f"{API}/offline/snapshots/{sid}/recovery-record", headers=auth("qe.ananya"),
        files={"file": ("recount.pdf", review_record_bytes("One manifested crate was not found"), "application/pdf")},
        data={
            "disposition": "DISCREPANCY_SEGREGATED", "counted_packages": json.dumps(counted[:1]),
            "locations": '["TRUCK","STAGING_LANE"]',
            "note": f"{counted[1]} not found on truck or staging lane during the count.",
        },
    )
    assert receipt.status_code in (200, 409, 422), receipt.json()
    closed = close(client, auth, ship["id"])
    if closed.status_code == 200:
        departure = depart(client, auth("disp.kiran"), ship["id"])
        assert departure.status_code == 409, f"Absent crate remained loaded and departure returned {departure.status_code}"
    else:
        assert closed.status_code == 409
    assert_no_departure(db, ship["id"])



def test_release5911_discrepancy_resolution_requires_fresh_rescan(client, auth, db):
    import json
    from tests.test_dispatch import scan

    first, _ = recovery_sessions(client, auth, db)
    ship, sid, _ = first
    found, missing = manifest_labels(db, ship["id"])
    response = client.post(
        f"{API}/offline/snapshots/{sid}/recovery-record", headers=auth("qe.ananya"),
        files={"file": ("recount.pdf", review_record_bytes("Synthetic: one manifested crate missing"), "application/pdf")},
        data={"disposition": "DISCREPANCY_SEGREGATED", "counted_packages": json.dumps([found]),
              "locations": '["TRUCK","STAGING_LANE"]', "note": "Missing crate was not found in either location."},
    )
    assert response.status_code == 200, response.json()
    view = response.json()
    assert view["settlement"] == "RECOVERED" and view["cargo_reconciled"] is False
    [task_id] = view["discrepancy_task_ids"]
    blocked = close(client, auth, ship["id"])
    assert blocked.status_code == 409 and any(
        b["code"] == "PHYSICAL_TASK_OPEN" and b["task_id"] == task_id
        for b in blocked.json()["error"]["details"]["blockers"]
    )
    assert depart(client, auth("disp.kiran"), ship["id"]).status_code == 409
    assert_no_departure(db, ship["id"])
    task = db.get(m.SegregationTask, task_id)
    assert task.shipment_id == ship["id"] and task.type == "MANIFEST_DISCREPANCY"
    pkg = db.get(m.Package, task.package_id)
    load = db.scalar(select(m.Load).where(m.Load.package_id == pkg.id, m.Load.removed_at.is_(None)))
    original_scan = db.get(m.Scan, load.accepted_scan_id)
    old_id, token = original_scan.client_event_id, pkg.token

    endpoint = f"{API}/segregation-tasks/{task_id}/complete"
    reason = {"reason": "Synthetic fixture: crate still missing, removed from manifest"}
    assert client.post(endpoint, headers=auth("disp.kiran"), json=reason).status_code == 403
    assert client.post(endpoint, headers=auth("qe.ananya"), json=reason).status_code == 200
    assert manifest_labels(db, ship["id"]) == [found]
    assert close(client, auth, ship["id"]).status_code == 409
    retried = scan(client, auth, ship["id"], token, old_id)
    assert retried.status_code == 200 and retried.json()["replay"] is True
    assert manifest_labels(db, ship["id"]) == [found]
    assert scan(client, auth, ship["id"], token, "fixture-crate-found-fresh-scan").json()["decision"] == "ACCEPTED"
    assert manifest_labels(db, ship["id"]) == sorted([found, missing])
    assert close(client, auth, ship["id"]).status_code == 200
    assert depart(client, auth("disp.kiran"), ship["id"]).status_code == 200

def test_final45_raw_json_rejects_coerced_integer_fields(client, auth, db):
    import json

    _, _, _, pkg, _, ship = setup(client, auth, db)
    assert snap(client, auth, ship["id"]).status_code == 200
    event = ev("dev-a1", 1, GEN, pkg["token"], ship["id"], "ONLINE", version=2)
    data = json.dumps({"device_id": "dev-a1", "events": [event]}, separators=(",", ":"))
    headers = {**auth("disp.kiran"), "Content-Type": "application/json"}
    for field, value in (("seq", 1), ("chain_version", 2)):
        for invalid in (f'"{value}"', f"{value}.0", f"{value}e0", "true"):
            raw = data.replace(f'"{field}":{value}', f'"{field}":{invalid}', 1)
            assert raw != data
            r = client.post(f"{API}/sync/scans", content=raw, headers=headers)
            assert r.status_code == 422, (field, invalid, r.status_code)
    db.expire_all()
    assert db.get(m.Device, "dev-a1").last_seq == 0
    assert db.get(m.DeviceEvent, ("dev-a1", 1)) is None
    assert sync(client, auth, "dev-a1", None, [event]).json()["chain"]["server_seq"] == 1


def test_final45_raw_json_rejects_duplicate_hashed_member(client, auth, db):
    import json

    _, _, _, pkg, _, ship = setup(client, auth, db)
    assert snap(client, auth, ship["id"]).status_code == 200
    event = ev("dev-a1", 1, GEN, pkg["token"], ship["id"], "ONLINE", version=2)
    body = json.dumps({"device_id": "dev-a1", "events": [event]}, separators=(",", ":"))
    raw = body.replace('"seq":1', '"seq":1,"seq":1', 1)
    assert raw != body
    r = client.post(f"{API}/sync/scans", content=raw,
                    headers={**auth("disp.kiran"), "Content-Type": "application/json"})
    assert r.status_code in (400, 422), f"Duplicate hashed member returned HTTP {r.status_code}"
    db.expire_all()
    assert db.get(m.Device, "dev-a1").last_seq == 0


def test_final45_cross_device_collision_preserves_losing_reconciliation(client, auth, db, monkeypatch):
    from app.features.passport_crypto.service import chain_hash

    _, _, _, pkg, _, ship = setup(client, auth, db)
    event_a, event_b = [
        ev(device, 1, GEN, pkg["token"], ship["id"], "PROVISIONAL_ACCEPT", version=2,
           snapshot_id=snap(client, auth, ship["id"], device=device).json()["snapshot_id"])
        for device in ("dev-a1", "dev-b2")
    ]
    event_b["client_event_id"] = event_a["client_event_id"]
    event_b["hash"] = chain_hash(GEN, event_b)
    first = sync(client, auth, "dev-a1", None, [event_a]).json()["results"][0]
    assert first["outcome"] == "ACCEPTED"
    monkeypatch.setattr(client._transport, "raise_server_exceptions", False)
    r = sync(client, auth, "dev-b2", None, [event_b])
    assert r.status_code == 200, f"Losing device sync returned HTTP {r.status_code}"
    result = r.json()["results"][0]
    assert result["outcome"] == "CONFLICT" and result["segregation_task_id"]
    persisted = db.get(m.DeviceEvent, ("dev-b2", 1))
    assert persisted.outcome == "CONFLICT" and persisted.scan_id is None
    assert db.get(m.Device, "dev-b2").head_hash == event_b["hash"]



def test_release5911_recovery_insert_wins_over_concurrent_generic_upload(client, auth, db, monkeypatch):
    import hashlib
    from threading import Event
    from app.features.offline_scanner import service

    first, _ = recovery_sessions(client, auth, db)
    ship, sid, task = first
    data = review_record_bytes("Synthetic: dedicated recount wins the evidence insert")
    counted = manifest_labels(db, ship["id"])
    inserted, release = Event(), Event()
    original = service.put_evidence

    def pause_after_insert(*args, **kwargs):
        sha = original(*args, **kwargs)
        inserted.set()
        if not release.wait(20):
            raise RuntimeError("Timed out waiting for the concurrent upload")
        return sha

    def upload():
        return client.post(
            f"{API}/evidence", headers=auth("qm.farhan"),
            files={"file": ("generic.pdf", data, "application/pdf")}, data={"purpose": "OTHER"},
        )

    monkeypatch.setattr(service, "put_evidence", pause_after_insert)
    auth("qe.ananya")
    auth("qm.farhan")
    with ThreadPoolExecutor(2) as pool:
        pending = pool.submit(attach_recovery, client, auth, sid, data, counted)
        try:
            assert inserted.wait(10)
            generic = pool.submit(upload)
            _waiting_on_locks(1)
        finally:
            release.set()
        dedicated = pending.result(timeout=30)
        other = generic.result(timeout=30)
    assert dedicated.status_code == 200 and dedicated.json()["settlement"] == "RECOVERED"
    assert other.status_code in (200, 201)
    sha = hashlib.sha256(data).hexdigest()
    assert other.json()["sha256"] == sha
    row = db.get(m.RecoveryRecord, sha)
    assert (row.snapshot_id, row.shipment_id, row.task_id) == (sid, ship["id"], task)
    assert db.get(m.Evidence, sha).created_by == row.attested_by
    assert db.get(m.User, row.attested_by).username == "qe.ananya"


def test_release5911_duplicate_members_rejected_with_content_type_omitted(client, auth, db):
    import json

    _, _, _, pkg, _, ship = setup(client, auth, db)
    assert snap(client, auth, ship["id"]).status_code == 200
    event = ev("dev-a1", 1, GEN, pkg["token"], ship["id"], "ONLINE", version=2)
    body = json.dumps({"device_id": "dev-a1", "events": [event]}, separators=(",", ":"))
    raw = body.replace('"seq":1', '"seq":1,"seq":1', 1)
    assert raw != body
    request = client.build_request("POST", f"{API}/sync/scans", headers=auth("disp.kiran"), content=raw.encode())
    assert "content-type" not in request.headers
    response = client.send(request)
    assert response.status_code in (400, 415, 422), f"Undeclared JSON with a duplicate member returned HTTP {response.status_code}"
    db.expire_all()
    assert db.get(m.Device, "dev-a1").last_seq == 0


def test_release5911_distinct_conflicts_keep_distinct_tasks_and_replay(client, auth, db):
    from app.features.passport_crypto.service import chain_hash
    from tests.test_dispatch import scan

    _, _, order, pkg_a, pkg_b, a = setup(client, auth, db)
    response = client.post(
        f"{API}/shipments", headers=auth("disp.kiran"),
        json={"order_id": order["id"], "vehicle_no": "FIXTURE-B", "dock": "Test dock B"},
    )
    assert response.status_code == 201
    b = response.json()
    sid_a = snap(client, auth, a["id"], device="dev-a1").json()["snapshot_id"]
    sid_b = snap(client, auth, b["id"], device="dev-b2").json()["snapshot_id"]
    id_b = "fixture-event"
    assert scan(client, auth, a["id"], pkg_a["token"], id_b).json()["decision"] == "ACCEPTED"
    assert settle(client, auth, sid_a).status_code == 200

    first = ev("dev-a1", 1, GEN, pkg_b["token"], a["id"], "PROVISIONAL_ACCEPT", version=2, snapshot_id=sid_a)
    first["client_event_id"] = "dev-b2:" + id_b
    first["hash"] = chain_hash(GEN, first)
    owned = sync(client, auth, "dev-a1", None, [first]).json()["results"][0]
    assert owned["outcome"] == "CONFLICT" and owned["segregation_task_id"]

    other = ev("dev-b2", 1, GEN, pkg_b["token"], b["id"], "PROVISIONAL_ACCEPT", version=2, snapshot_id=sid_b)
    other["client_event_id"] = id_b
    other["hash"] = chain_hash(GEN, other)
    refusal = sync(client, auth, "dev-b2", None, [other]).json()["results"][0]
    replay = sync(client, auth, "dev-b2", None, [other]).json()["results"][0]
    assert refusal["outcome"] == "CONFLICT"
    assert replay["outcome"] == "DUPLICATE" and replay["original_outcome"] == "CONFLICT"
    assert refusal["segregation_task_id"] and refusal["segregation_task_id"] != owned["segregation_task_id"], (
        f"Distinct conflict lacks its own task: first={owned['segregation_task_id']}, "
        f"second={refusal['segregation_task_id']}, replay={replay['segregation_task_id']}"
    )
    assert replay["segregation_task_id"] == refusal["segregation_task_id"]
    assert db.get(m.SegregationTask, refusal["segregation_task_id"]).shipment_id == b["id"]



def test_boundary_migration_recounts_from_0009_do_not_silently_release(client, auth, db, tmp_path):
    """Create the recount using the old service, then upgrade a synthetic populated 0009 database."""
    from io import BytesIO
    import os
    from pathlib import Path
    import subprocess
    import sys
    import tarfile

    from alembic import command
    from alembic.config import Config
    from sqlalchemy.exc import DBAPIError

    _, _, _, a, b, ship = setup(client, auth, db)
    from tests.test_dispatch import scan
    from sqlalchemy import func, update
    from datetime import timedelta

    # Establish deterministic freshness for the synthetic setup scans.
    now = db.scalar(select(func.clock_timestamp()))
    for kind, minutes in (("ENROLL", 4), ("RECHECK", 2)):
        db.execute(update(m.SealCheck).where(m.SealCheck.package_id.in_([a["id"], b["id"]]),
                                           m.SealCheck.kind == kind)
                   .values(created_at=now - timedelta(minutes=minutes)))
    db.commit()
    for idx, pkg in enumerate((a, b), start=1):
        decision = scan(client, auth, ship["id"], pkg["token"], f"legacy-migration-{idx}")
        assert decision.status_code == 200 and decision.json()["decision"] == "ACCEPTED", decision.json()
    sid = snap(client, auth, ship["id"]).json()["snapshot_id"]
    pending = recover(client, auth, sid)
    assert pending.status_code == 200 and pending.json()["recovery_requested_at"]
    task_id = pending.json()["recovery_task_id"]

    backend = Path.cwd()
    conf = Config(str(backend / "alembic.ini"))
    conf.set_main_option("script_location", str(backend / "alembic"))
    conf.attributes["database_url"] = os.environ["DATABASE_URL"]
    db.rollback()
    command.downgrade(conf, "0009_recovery_records")

    # The earlier commit is an ancestor of the tested candidate. Use its actual service, with
    # the current run's disposable DB, evidence root and key configuration.
    history = tmp_path / "previous"
    history.mkdir()
    archive = subprocess.check_output(
        ["git", "archive", "c729a0598d5b1bb416d55bc64632205a736dda73", "backend/app"], cwd=backend.parent,
    )
    with tarfile.open(fileobj=BytesIO(archive)) as source:
        source.extractall(history, filter="data")
    record_file = tmp_path / "synthetic-recount.pdf"
    record_bytes = review_record_bytes("Synthetic 0009 recount with one missing manifested crate")
    record_file.write_bytes(record_bytes)
    old_program = """
from pathlib import Path
import sys

from sqlalchemy import select
from app.core.auth import load_principal
from app.db.models import User
from app.db.session import session_factory
from app.features.offline_scanner.service import attach_recovery_record

sid, found, record = sys.argv[1:]
with session_factory()() as db:
    qe = db.scalar(select(User).where(User.username == "qe.ananya"))
    p = load_principal(db, qe.id)
    result = attach_recovery_record(
        db, p, sid, Path(record).read_bytes(), "synthetic-recount.pdf",
        disposition="DISCREPANCY_SEGREGATED", counted_packages=[found],
        locations=["TRUCK", "STAGING_LANE"], note="Synthetic fixture: second crate not located.",
    )
    assert result["settlement"] == "RECOVERED"
    db.commit()
"""
    old_backend = history / "backend"
    subprocess.run(
        [sys.executable, "-B", "-c", old_program, sid, a["label"], str(record_file)],
        cwd=old_backend, env={**os.environ, "PYTHONPATH": str(old_backend)}, check=True,
    )
    record = db.scalars(select(m.RecoveryRecord).where(m.RecoveryRecord.snapshot_id == sid)).one()
    assert record.task_id == task_id
    assert record.manifest == sorted([a["label"], b["label"]])
    assert record.counted_scope["packages"] == [a["label"]]
    assert "missing" not in record.counted_scope
    record_key = record.sha256
    audit_prefix = list(db.execute(select(m.AuditEvent.seq, m.AuditEvent.hash).order_by(m.AuditEvent.seq)))
    db.rollback()
    try:
        command.upgrade(conf, "head")
    except (DBAPIError, RuntimeError) as err:
        if "UNRECONCILED_LEGACY_CARGO" not in str(err):
            raise
        assert db.scalar(text("SELECT version_num FROM alembic_version")) == "0009_recovery_records"
        assert db.get(m.RecoveryRecord, record_key).manifest == sorted([a["label"], b["label"]])
        return

    assert db.get(m.RecoveryRecord, record_key).manifest == sorted([a["label"], b["label"]])
    assert list(db.execute(select(m.AuditEvent.seq, m.AuditEvent.hash).where(
        m.AuditEvent.seq <= audit_prefix[-1][0]).order_by(m.AuditEvent.seq))) == audit_prefix
    result = close(client, auth, ship["id"])
    if result.status_code == 200:
        departure = depart(client, auth("disp.kiran"), ship["id"])
        assert departure.status_code == 409, "Upgraded 0009 recount allowed departure with missing cargo still manifested"
    else:
        assert result.status_code == 409, result.json()
    assert_no_departure(db, ship["id"])
