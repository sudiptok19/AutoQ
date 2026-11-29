"""Release blockers from Astra's independent acceptance of c729a05 (datasets/acceptance/FINAL45_REVIEW.md).
Each test reproduces one finding: the legitimate path, invalid input, replay, competing requests and the persisted
business consequence. Real PostgreSQL."""
import hashlib
import json
import threading
from concurrent.futures import ThreadPoolExecutor

import pytest
from sqlalchemy import select

from app.db import models as m
from tests.test_chain_v2 import ev
from tests.test_dispatch import scan, setup
from tests.test_offline_release_blockers import attach, blockers, close, loaded_online, manifest_labels, record_pdf, recover
from tests.test_offline_scanner import GEN, snap, sync
from tests.test_release_blockers_r2 import depart

API = "/api/v1"


def pending_recovery(client, auth, db, device="dev-a1"):
    *_, a, b, shp = loaded_online(client, auth, db)
    sid = snap(client, auth, shp["id"], device=device).json()["snapshot_id"]
    task = recover(client, auth, sid).json()["recovery_task_id"]
    return a, b, shp, sid, task


def still_blocked(client, auth, db, shp_id, sid, task):
    db.expire_all()
    assert db.get(m.OfflineSnapshot, sid).settled_at is None
    assert db.get(m.SegregationTask, task).status == "OPEN"
    assert {"SNAPSHOT_UNSETTLED", "PHYSICAL_TASK_OPEN"} <= set(blockers(close(client, auth, shp_id)))


def no_departure(db, shp_id):
    db.expire_all()
    assert db.scalar(select(m.MovementEvent.id).where(m.MovementEvent.shipment_id == shp_id, m.MovementEvent.type == "DEPARTED")) is None


# ── 1. a recount that misses a manifested crate ─────────────────────────────────────────────────────────────────
def test_missing_manifested_crate_stays_a_release_blocker_until_resolved(client, auth, db):
    a, b, shp, sid, task = pending_recovery(client, auth, db)
    found, missing = manifest_labels(db, shp["id"])
    r = attach(client, auth, sid, counted=[found], disposition="DISCREPANCY_SEGREGATED", note=f"{missing} not on the truck or in staging")
    assert r.status_code == 200, r.text
    body = r.json()
    # The inspection is complete (the snapshot settles), the cargo is not reconciled.
    assert body["settlement"] == "RECOVERED" and body["cargo_reconciled"] is False and len(body["discrepancy_task_ids"]) == 1
    [dtid] = body["discrepancy_task_ids"]
    t = db.get(m.SegregationTask, dtid)
    assert (t.type, t.status, t.shipment_id, db.get(m.Package, t.package_id).label) == ("MANIFEST_DISCREPANCY", "OPEN", shp["id"], missing)
    row = db.scalars(select(m.RecoveryRecord).where(m.RecoveryRecord.snapshot_id == sid)).one()
    assert row.counted_scope["missing"] == [missing] and row.counted_scope["extra"] == []
    # Close and departure both refuse while the crate is unaccounted for.
    rc = close(client, auth, shp["id"])
    assert rc.status_code == 409 and any(x["code"] == "PHYSICAL_TASK_OPEN" and x["task_id"] == dtid for x in rc.json()["error"]["details"]["blockers"])
    assert depart(client, auth, shp["id"]).status_code == 409
    no_departure(db, shp["id"])
    # Only a quality engineer or manager resolves it; resolving takes the crate off the manifest.
    assert client.post(f"{API}/segregation-tasks/{dtid}/complete", json={"reason": "not found"}, headers=auth("disp.kiran")).status_code == 403
    done = client.post(f"{API}/segregation-tasks/{dtid}/complete", json={"reason": "Searched yard and cage: crate not found, removed from manifest"},
                       headers=auth("qe.ananya"))
    assert done.status_code == 200 and done.json()["status"] == "COMPLETED"
    assert manifest_labels(db, shp["id"]) == [found]
    # The crate turns up: it is loaded again only through the full gate, then the truck can close.
    crate = a if a["label"] == missing else b
    assert scan(client, auth, shp["id"], crate["token"], "found-1").json()["decision"] == "ACCEPTED"
    assert manifest_labels(db, shp["id"]) == sorted([found, missing])
    assert close(client, auth, shp["id"]).json()["status"] == "CLOSED"


def test_matching_recount_leaves_no_discrepancy(client, auth, db):
    _, _, shp, sid, _ = pending_recovery(client, auth, db)
    r = attach(client, auth, sid, counted=manifest_labels(db, shp["id"])).json()
    assert r["cargo_reconciled"] is True and r["discrepancy_task_ids"] == []
    assert close(client, auth, shp["id"]).json()["status"] == "CLOSED"


def test_recount_scope_is_always_stated_never_defaulted(client, auth, db):
    _, _, shp, sid, task = pending_recovery(client, auth, db)
    for omit in ("counted_packages", "locations"):
        data = {"disposition": "MATCHES_MANIFEST", "counted_packages": json.dumps(manifest_labels(db, shp["id"])), "locations": '["TRUCK","STAGING_LANE"]'}
        del data[omit]
        r = client.post(f"{API}/offline/snapshots/{sid}/recovery-record", headers=auth("qe.ananya"),
                        files={"file": ("recount.pdf", record_pdf(omit), "application/pdf")}, data=data)
        assert r.status_code == 422, (omit, r.status_code)
    still_blocked(client, auth, db, shp["id"], sid, task)


# ── 2. evidence ownership is decided by the insert ──────────────────────────────────────────────────────────────
def _pause_put_evidence(monkeypatch):
    from app.features.offline_scanner import service
    reached, release = threading.Event(), threading.Event()
    original = service.put_evidence

    def paused(*a, **kw):
        reached.set()
        assert release.wait(20)
        return original(*a, **kw)
    monkeypatch.setattr(service, "put_evidence", paused)
    return reached, release


def test_generic_upload_winning_the_digest_does_not_become_a_recovery_record(client, auth, db, monkeypatch):
    _, _, shp, sid, task = pending_recovery(client, auth, db)
    data = record_pdf("raced by a generic upload")
    reached, release = _pause_put_evidence(monkeypatch)
    with ThreadPoolExecutor(1) as pool:
        pending = pool.submit(attach, client, auth, sid, counted=manifest_labels(db, shp["id"]), data=data)
        try:
            assert reached.wait(10)                    # the attach passed its digest pre-check, then a generic upload wins
            g = client.post(f"{API}/evidence", headers=auth("qm.farhan"), files={"file": ("qa.pdf", data, "application/pdf")}, data={"purpose": "OTHER"})
            assert g.status_code in (200, 201)
        finally:
            release.set()
        r = pending.result(timeout=30)
    assert r.status_code == 422 and r.json()["error"]["code"] == "EVIDENCE_NOT_LINKED"
    assert db.get(m.RecoveryRecord, hashlib.sha256(data).hexdigest()) is None
    still_blocked(client, auth, db, shp["id"], sid, task)
    # A fresh record for the same recovery still settles it.
    assert attach(client, auth, sid, counted=manifest_labels(db, shp["id"])).status_code == 200


def test_put_evidence_exclusive_waits_for_and_loses_to_an_uncommitted_writer(db):
    """The index insert arbitrates even when the other writer has not committed yet."""
    from app.core.storage import EvidenceExists, put_evidence
    from app.db.session import session_factory
    data = record_pdf("uncommitted peer")
    other = session_factory()()
    try:
        put_evidence(other, data, "application/pdf", "UPLOAD", None)          # inserted, not committed
        outcome = {}

        def exclusive():
            with session_factory()() as s:
                try:
                    put_evidence(s, data, "application/pdf", "UPLOAD", None, exclusive=True)
                    outcome["r"] = "created"
                except EvidenceExists:
                    outcome["r"] = "lost"
        t = threading.Thread(target=exclusive)
        t.start()
        t.join(1.5)
        assert t.is_alive()                                                    # waiting on the peer's row
        other.commit()
        t.join(10)
        assert outcome["r"] == "lost"
    finally:
        other.close()


# ── 3. portable, idempotent blob installation ───────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("windows_semantics", [False, True], ids=["posix", "windows"])
def test_concurrent_identical_blob_installs_are_idempotent(tmp_path, monkeypatch, windows_semantics):
    """Both writers find no file, then install in turn: the second replaces onto the first's read-only file, which
    Windows refuses. Either way both succeed and one correct read-only file remains."""
    from pathlib import Path
    from app.core import storage
    data = record_pdf("blob")
    sha = hashlib.sha256(data).hexdigest()
    target = tmp_path / sha[:2] / sha[2:4] / sha
    real_matches, real_replace, real_chmod = storage._matches, storage.os.replace, storage.os.chmod
    both_checked, first_readonly, lock, local = threading.Barrier(2), threading.Event(), threading.Lock(), threading.local()
    turns = []

    def matches(path, digest):
        r = real_matches(path, digest)
        if not getattr(local, "checked", False):
            local.checked = True
            both_checked.wait(5)              # both passed the "already installed?" check
        return r

    def replace(src, dst):
        if Path(dst) == target:
            with lock:
                turns.append(1)
                turn = len(turns)
            if turn == 2:
                assert first_readonly.wait(5)
                if windows_semantics and Path(dst).exists() and not (Path(dst).stat().st_mode & 0o200):
                    raise PermissionError(13, "Access is denied", str(dst))
        return real_replace(src, dst)

    def chmod(path, mode):
        r = real_chmod(path, mode)
        if Path(path) == target and mode == 0o444:
            first_readonly.set()
        return r
    monkeypatch.setattr(storage, "_matches", matches)
    monkeypatch.setattr(storage.os, "replace", replace)
    monkeypatch.setattr(storage.os, "chmod", chmod)
    with ThreadPoolExecutor(2) as pool:
        list(pool.map(lambda _: storage._install(target, sha, data), range(2)))
    assert len(turns) == 2
    assert target.read_bytes() == data and not (target.stat().st_mode & 0o222)
    assert [x.name for x in target.parent.iterdir()] == [sha]                  # no temp files left behind


def test_a_corrupt_blob_at_the_address_is_replaced_never_trusted(tmp_path):
    from app.core import storage
    data = record_pdf("corrupt")
    sha = hashlib.sha256(data).hexdigest()
    target = tmp_path / sha
    target.write_bytes(b"truncated")
    target.chmod(0o444)
    storage._install(target, sha, data)
    assert target.read_bytes() == data


# ── 4. two offline devices with the same event id ───────────────────────────────────────────────────────────────
def test_cross_device_event_id_collision_records_the_losers_conflict(client, auth, db):
    from app.features.passport_crypto.service import chain_hash
    _, _, _, pkg, _, ship = setup(client, auth, db)
    ea, eb = [ev(d, 1, GEN, pkg["token"], ship["id"], "PROVISIONAL_ACCEPT", version=2,
                 snapshot_id=snap(client, auth, ship["id"], device=d).json()["snapshot_id"]) for d in ("dev-a1", "dev-b2")]
    eb["client_event_id"] = ea["client_event_id"]
    eb["hash"] = chain_hash(GEN, eb)
    first = sync(client, auth, "dev-a1", None, [ea]).json()["results"][0]
    assert first["outcome"] == "ACCEPTED"
    r = sync(client, auth, "dev-b2", None, [eb])
    assert r.status_code == 200, r.text
    res = r.json()["results"][0]
    assert res["outcome"] == "CONFLICT" and res["segregation_task_id"] and res["scan"] is None
    db.expire_all()
    lost = db.get(m.DeviceEvent, ("dev-b2", 1))
    assert (lost.outcome, lost.scan_id) == ("CONFLICT", None)
    assert db.get(m.Device, "dev-b2").head_hash == eb["hash"] and db.get(m.Device, "dev-b2").last_seq == 1
    # The winner is untouched: one scan, one load, owned by device A.
    owner = db.scalars(select(m.Scan).where(m.Scan.client_event_id == ea["client_event_id"])).one()
    assert owner.device_id == "dev-a1" and db.get(m.DeviceEvent, ("dev-a1", 1)).scan_id == owner.id
    assert len(list(db.scalars(select(m.Load).where(m.Load.package_id == pkg["id"], m.Load.removed_at.is_(None))))) == 1
    task = db.get(m.SegregationTask, res["segregation_task_id"])
    assert task.status == "OPEN" and task.shipment_id == ship["id"]
    # The loser's response may be lost: the replay repeats the same conflict and its own task.
    again = sync(client, auth, "dev-b2", None, [eb]).json()["results"][0]
    assert (again["outcome"], again["original_outcome"], again["segregation_task_id"]) == ("DUPLICATE", "CONFLICT", task.id)
    # A third device colliding gets its own task, not B's.
    ec = ev("dev-c3", 1, GEN, pkg["token"], ship["id"], "PROVISIONAL_ACCEPT", version=2,
            snapshot_id=snap(client, auth, ship["id"], device="dev-c3").json()["snapshot_id"])
    ec["client_event_id"] = ea["client_event_id"]
    ec["hash"] = chain_hash(GEN, ec)
    third = sync(client, auth, "dev-c3", None, [ec]).json()["results"][0]
    assert third["outcome"] == "CONFLICT" and third["segregation_task_id"] not in (None, task.id)
    assert "PHYSICAL_TASK_OPEN" in blockers(close(client, auth, ship["id"]))


# ── 5. strict JSON ingress ──────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("mutate", [
    lambda s: s.replace('"seq":1', '"seq":1,"seq":1', 1),                     # duplicate hashed member
    lambda s: s.replace('"device_id":"dev-a1"', '"device_id":"dev-a1","device_id":"dev-a1"', 1),
    lambda s: s.replace('"local_reasons":[]', '"local_reasons":[{"code":"X","code":"Y"}]', 1),   # nested
    lambda s: s.replace('"seq":1', '"seq":NaN', 1),
], ids=["duplicate-hashed", "duplicate-top", "duplicate-nested", "nan"])
def test_sync_rejects_non_strict_json_before_decoding(client, auth, db, mutate):
    _, _, _, pkg, _, ship = setup(client, auth, db)
    assert snap(client, auth, ship["id"]).status_code == 200
    event = ev("dev-a1", 1, GEN, pkg["token"], ship["id"], "ONLINE", version=2)
    event["local_reasons"] = []
    body = json.dumps({"device_id": "dev-a1", "events": [event]}, separators=(",", ":"))
    raw = mutate(body)
    assert raw != body
    r = client.post(f"{API}/sync/scans", content=raw, headers={**auth("disp.kiran"), "Content-Type": "application/json"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "VALIDATION", r.text
    db.expire_all()
    assert db.get(m.Device, "dev-a1").last_seq == 0
    assert sync(client, auth, "dev-a1", None, [event]).json()["chain"]["server_seq"] == 1     # the strict body is accepted


def test_strict_json_applies_to_every_route_and_leaves_uploads_alone(client, auth):
    r = client.post(f"{API}/shipments", content='{"order_id":"x","order_id":"y","vehicle_no":"WB","dock":"D"}',
                    headers={**auth("disp.kiran"), "Content-Type": "application/json; charset=utf-8"})
    assert r.status_code == 422 and r.json()["error"]["details"]["reason"] == "DUPLICATE_MEMBER"
    up = client.post(f"{API}/evidence", files={"file": ("x.pdf", record_pdf("multipart"), "application/pdf")}, data={"purpose": "OTHER"},
                     headers=auth("qe.ananya"))
    assert up.status_code in (200, 201)


def test_strict_json_problem_detector():
    from app.core.strict_json import problem
    assert problem(b'{"a":1,"b":{"a":2}}') is None                     # same name in different objects is fine
    assert problem(b'[{"a":1},{"a":1}]') is None
    assert problem(b'{"a":1,"a":1}')[1]["reason"] == "DUPLICATE_MEMBER"
    assert problem(b'{"a":Infinity}')[1]["reason"] == "MALFORMED"
    assert problem(b"\xff")[1]["reason"] == "ENCODING"
    assert problem(b"") is None


# ── 6. explicit v1 null on the wire (the scanner half is in frontend/src/scanner/offline.test.ts) ─────────────
def test_v1_explicit_null_provisional_is_a_conflict_and_never_loads(client, auth, db):
    _, _, _, pkg, _, ship = setup(client, auth, db)
    assert snap(client, auth, ship["id"]).status_code == 200                    # the device does hold a valid snapshot
    e = ev("dev-a1", 1, GEN, pkg["token"], ship["id"], "PROVISIONAL_ACCEPT")
    e["snapshot_id"] = None
    r = sync(client, auth, "dev-a1", None, [e]).json()["results"][0]
    assert r["outcome"] == "CONFLICT" and "SNAPSHOT_REQUIRED" in r["note"]
    db.expire_all()
    assert db.scalar(select(m.Load.id).where(m.Load.package_id == pkg["id"], m.Load.removed_at.is_(None))) is None
