"""Release blockers from the independent review of 5911cc9 (PR #46 boundary contract; regressions on PR #44 at 2b050f7).
1. A physical conflict owns its task by the event's identity, linked in the event's transaction; replays read the link.
2. Strict JSON covers every body the framework decodes as JSON, including requests with no Content-Type.
3. Recount records written under 0009 cannot release a missing crate after the upgrade. Real PostgreSQL."""
import hashlib
import json
import os
from datetime import timedelta
from pathlib import Path

import pytest
from sqlalchemy import func, select, text, update

from app.core import audit
from app.db import models as m
from app.features.dispatch import segregation
from tests.test_chain_v2 import ev
from tests.test_dispatch import scan, setup
from tests.test_offline_release_blockers import blockers, close, loaded_online, manifest_labels, recover, record_pdf, settle
from tests.test_offline_scanner import GEN, snap, sync
from tests.test_release_blockers_r2 import depart

API = "/api/v1"


def _alembic(cmd: str, rev: str):
    from alembic import command
    from alembic.config import Config
    root = Path(__file__).resolve().parents[1]
    cfg = Config(str(root / "alembic.ini"))
    cfg.set_main_option("script_location", str(root / "alembic"))
    cfg.attributes["database_url"] = os.environ["DATABASE_URL"]
    getattr(command, cmd)(cfg, rev)


@pytest.fixture
def at_head(db):
    yield
    db.rollback()
    _alembic("upgrade", "head")       # every test leaves the schema where the suite expects it


def migrate(db, cmd, rev):
    db.rollback()                     # release this session's locks, or the DDL waits on them
    _alembic(cmd, rev)
    db.expire_all()


# ── 1. physical task ownership ──────────────────────────────────────────────────────────────────────────────────
def test_distinct_conflicts_keep_distinct_tasks_even_when_old_key_shapes_collide(client, auth, db):
    """Astra's reproduction: a refused load whose client id is 'dev-b2:X' and dev-b2's provenance conflict on id 'X'
    used to share the dedupe key 'offline:dev-b2:X', so the second conflict got no task."""
    from app.features.passport_crypto.service import chain_hash
    _, _, order, pkg_a, pkg_b, a = setup(client, auth, db)
    b = client.post(f"{API}/shipments", headers=auth("disp.kiran"), json={"order_id": order["id"], "vehicle_no": "FIXTURE-B", "dock": "Dock B"}).json()
    sid_a = snap(client, auth, a["id"], device="dev-a1").json()["snapshot_id"]
    sid_b = snap(client, auth, b["id"], device="dev-b2").json()["snapshot_id"]
    assert scan(client, auth, a["id"], pkg_a["token"], "X").json()["decision"] == "ACCEPTED"
    assert settle(client, auth, sid_a).status_code == 200
    first = ev("dev-a1", 1, GEN, pkg_b["token"], a["id"], "PROVISIONAL_ACCEPT", version=2, snapshot_id=sid_a)
    first["client_event_id"] = "dev-b2:X"
    first["hash"] = chain_hash(GEN, first)
    owned = sync(client, auth, "dev-a1", None, [first]).json()["results"][0]
    other = ev("dev-b2", 1, GEN, pkg_b["token"], b["id"], "PROVISIONAL_ACCEPT", version=2, snapshot_id=sid_b)
    other["client_event_id"] = "X"
    other["hash"] = chain_hash(GEN, other)
    refusal = sync(client, auth, "dev-b2", None, [other]).json()["results"][0]
    replay = sync(client, auth, "dev-b2", None, [other]).json()["results"][0]
    assert owned["outcome"] == refusal["outcome"] == "CONFLICT"
    assert owned["segregation_task_id"] and refusal["segregation_task_id"] and owned["segregation_task_id"] != refusal["segregation_task_id"]
    assert (replay["outcome"], replay["original_outcome"], replay["segregation_task_id"]) == ("DUPLICATE", "CONFLICT", refusal["segregation_task_id"])
    db.expire_all()
    assert db.get(m.SegregationTask, refusal["segregation_task_id"]).shipment_id == b["id"]
    links = {(x.device_id, x.seq): x.task_id for x in db.scalars(select(m.DeviceEventTask))}
    assert links == {("dev-a1", 1): owned["segregation_task_id"], ("dev-b2", 1): refusal["segregation_task_id"]}
    # The completed task's status is what a later replay reports.
    assert client.post(f"{API}/segregation-tasks/{refusal['segregation_task_id']}/complete", json={"reason": "Verified at Dock B: not aboard"},
                       headers=auth("qe.ananya")).status_code == 200
    again = sync(client, auth, "dev-b2", None, [other]).json()["results"][0]
    assert (again["segregation_task_id"], again["segregation_task_status"]) == (refusal["segregation_task_id"], "COMPLETED")


def test_a_taken_task_identity_is_never_adopted(client, auth, db):
    """If the event's own task key is already taken, the sync refuses instead of borrowing that task."""
    from app.features.dispatch import segregation
    *_, a, b, shp = loaded_online(client, auth, db)
    sid = snap(client, auth, shp["id"]).json()["snapshot_id"]
    assert settle(client, auth, sid).status_code == 200
    squatter = segregation.create(db, type="SEGREGATION_REQUIRED", dedupe_key="device-event:dev-a1:1", reason="unrelated", shipment_id=shp["id"])
    db.commit()
    e = ev("dev-a1", 1, GEN, a["token"], shp["id"], "PROVISIONAL_ACCEPT", version=2, snapshot_id=sid)
    r = sync(client, auth, "dev-a1", None, [e])
    assert r.status_code == 409 and r.json()["error"]["code"] == "TASK_IDENTITY_CONFLICT"
    db.expire_all()
    assert db.get(m.Device, "dev-a1").last_seq == 0 and db.get(m.DeviceEvent, ("dev-a1", 1)) is None
    assert db.scalar(select(m.DeviceEventTask.task_id).where(m.DeviceEventTask.task_id == squatter)) is None


def test_an_unlinked_conflict_replays_without_borrowing_a_task(client, auth, db, at_head):
    """An older conflict whose task could not be proven its own replays with no task and an explicit-review note."""
    *_, a, b, shp = loaded_online(client, auth, db)
    sid = snap(client, auth, shp["id"]).json()["snapshot_id"]
    assert settle(client, auth, sid).status_code == 200
    e = ev("dev-a1", 1, GEN, a["token"], shp["id"], "PROVISIONAL_ACCEPT", version=2, snapshot_id=sid)
    first = sync(client, auth, "dev-a1", None, [e]).json()["results"][0]
    db.execute(text("DELETE FROM device_event_tasks")); db.commit()
    r = sync(client, auth, "dev-a1", None, [e]).json()["results"][0]
    assert r["outcome"] == "DUPLICATE" and r["original_outcome"] == "CONFLICT"
    assert r["segregation_task_id"] is None and "reconcile this event explicitly" in r["note"]
    assert db.get(m.SegregationTask, first["segregation_task_id"]).status == "OPEN"     # the task itself is untouched


def test_upgrade_links_older_conflicts_only_on_positive_evidence(client, auth, db, at_head):
    from app.features.passport_crypto.service import chain_hash
    _, _, _, pkg, other_pkg, ship = setup(client, auth, db)
    # A refused load (task names the event's scan) and two provenance conflicts on the same event id.
    sid = snap(client, auth, ship["id"], device="dev-r1").json()["snapshot_id"]
    assert settle(client, auth, sid, device="dev-r1").status_code == 200
    refused = ev("dev-r1", 1, GEN, other_pkg["token"], ship["id"], "PROVISIONAL_ACCEPT", version=2, snapshot_id=sid)
    r_refused = sync(client, auth, "dev-r1", None, [refused]).json()["results"][0]
    owner = ev("dev-a1", 1, GEN, pkg["token"], ship["id"], "PROVISIONAL_ACCEPT", version=2,
               snapshot_id=snap(client, auth, ship["id"], device="dev-a1").json()["snapshot_id"])
    assert sync(client, auth, "dev-a1", None, [owner]).json()["results"][0]["outcome"] == "ACCEPTED"
    tasks = {}
    for d in ("dev-b2", "dev-c3"):
        x = ev(d, 1, GEN, pkg["token"], ship["id"], "PROVISIONAL_ACCEPT", version=2,
               snapshot_id=snap(client, auth, ship["id"], device=d).json()["snapshot_id"])
        x["client_event_id"] = owner["client_event_id"]
        x["hash"] = chain_hash(GEN, x)
        tasks[d] = sync(client, auth, d, None, [x]).json()["results"][0]["segregation_task_id"]
    migrate(db, "downgrade", "0010_discrepancy_event_scope")
    # Rewrite the keys into the shapes older servers used: the refused load and dev-b2 under 'offline:{id}',
    # dev-c3 under 'offline:{device}:{id}'. dev-b2's task is then claimable by both provenance events.
    ceid = owner["client_event_id"]
    for task_id, key in ((r_refused["segregation_task_id"], f"offline:{refused['client_event_id']}"), (tasks["dev-b2"], f"offline:{ceid}"),
                         (tasks["dev-c3"], f"offline:dev-c3:{ceid}")):
        db.execute(text("UPDATE segregation_tasks SET dedupe_key = :k WHERE id = :i"), {"k": key, "i": task_id})
    db.commit()
    migrate(db, "upgrade", "head")
    links = {(x.device_id, x.seq): x.task_id for x in db.scalars(select(m.DeviceEventTask))}
    assert links == {("dev-r1", 1): r_refused["segregation_task_id"]}       # ambiguous provenance tasks stay unlinked


# ── 2. strict JSON follows the framework's classification ──────────────────────────────────────────────────────────
def _dup_sync_body(client, auth, db):
    _, _, _, pkg, _, ship = setup(client, auth, db)
    assert snap(client, auth, ship["id"]).status_code == 200
    e = ev("dev-a1", 1, GEN, pkg["token"], ship["id"], "ONLINE", version=2)
    body = json.dumps({"device_id": "dev-a1", "events": [e]}, separators=(",", ":"))
    return body.replace('"seq":1', '"seq":1,"seq":1', 1).encode(), e


@pytest.mark.parametrize("content_type", [None, "", "application/json", "application/json; charset=utf-8", "application/vnd.autoq+json", "APPLICATION/JSON"],
                         ids=["omitted", "empty", "json", "json-charset", "plus-json", "upper"])
def test_every_body_decoded_as_json_is_strict(client, auth, db, content_type):
    raw, _ = _dup_sync_body(client, auth, db)
    headers = auth("disp.kiran") | ({"Content-Type": content_type} if content_type is not None else {})
    req = client.build_request("POST", f"{API}/sync/scans", headers=headers, content=raw)
    assert req.headers.get_list("content-type") == ([] if content_type is None else [content_type])
    r = client.send(req)
    assert r.status_code == 422 and r.json()["error"]["details"]["reason"] == "DUPLICATE_MEMBER", (content_type, r.status_code)
    db.expire_all()
    assert db.get(m.Device, "dev-a1").last_seq == 0
    assert db.get(m.DeviceEvent, ("dev-a1", 1)) is None


def test_strict_body_without_content_type_is_forwarded_once(client, auth, db):
    _, e = _dup_sync_body(client, auth, db)
    req = client.build_request("POST", f"{API}/sync/scans", headers=auth("disp.kiran"),
                               content=json.dumps({"device_id": "dev-a1", "events": [e]}).encode())
    assert "content-type" not in req.headers
    r = client.send(req)
    assert r.status_code == 200 and r.json()["chain"]["server_seq"] == 1


def test_two_content_type_headers_are_refused_before_decoding(client, auth, db):
    raw, _ = _dup_sync_body(client, auth, db)
    headers = list(auth("disp.kiran").items()) + [("Content-Type", "application/json"), ("Content-Type", "text/plain")]
    req = client.build_request("POST", f"{API}/sync/scans", headers=headers, content=raw.replace(b',"seq":1', b"", 1))
    assert req.headers.get_list("content-type") == ["application/json", "text/plain"]
    r = client.send(req)
    assert r.status_code == 400 and r.json()["error"]["details"]["reason"] == "AMBIGUOUS_CONTENT_TYPE"
    db.expire_all()
    assert db.get(m.Device, "dev-a1").last_seq == 0


def test_declared_non_json_and_multipart_pass_through_unchanged(client, auth):
    data = record_pdf("multipart bytes")
    up = client.post(f"{API}/evidence", files={"file": ("x.pdf", data, "application/pdf")}, data={"purpose": "OTHER"}, headers=auth("qe.ananya"))
    assert up.status_code in (200, 201) and up.json()["sha256"] == hashlib.sha256(data).hexdigest()
    # A text body with a duplicate-looking payload is not JSON to the framework, so it is the route's to reject.
    r = client.post(f"{API}/sync/scans", content=b'{"a":1,"a":1}', headers=auth("disp.kiran") | {"Content-Type": "text/plain"})
    assert r.status_code == 422 and r.json()["error"]["details"].get("reason") != "DUPLICATE_MEMBER"


def test_classify_matches_the_framework():
    from app.core.strict_json import classify
    assert classify([]) == classify([b""]) == "json"
    assert classify([b"application/json"]) == classify([b"application/problem+json"]) == classify([b"Application/JSON; charset=utf-8"]) == "json"
    assert classify([b"multipart/form-data; boundary=x"]) == classify([b"text/plain"]) == classify([b"application/x-www-form-urlencoded"]) == "other"
    assert classify([b"application/json", b"text/plain"]) == "ambiguous"


# ── 3. recount records written under 0009 ────────────────────────────────────────────────────────────────────────
def _accept_replacement(client, auth, db, ship_id, crate):
    load = db.scalars(select(m.Load).where(m.Load.package_id == crate["id"], m.Load.removed_at.is_(None))).one()
    task_id = segregation.create(db, type="REMOVAL_REQUIRED", dedupe_key="fixture:verified-unload",
                                 reason="Synthetic fixture: unload the located crate before a fresh scan",
                                 shipment_id=ship_id, package_id=crate["id"], scan_id=load.accepted_scan_id)
    db.commit()
    done = client.post(f"{API}/segregation-tasks/{task_id}/complete", json={"reason": "Synthetic verified unload"},
                       headers=auth("qe.ananya"))
    assert done.status_code == 200, done.text
    fresh = scan(client, auth, ship_id, crate["token"], "fresh-post-recount")
    assert fresh.status_code == 200 and fresh.json()["decision"] == "ACCEPTED", fresh.text
    return fresh.json()["scan_id"]


def _legacy_recount(client, auth, db, *, status=None, unload=False, revalidate_before_upgrade=False):
    """A recovery settled by a 0009-era record: counted one of two manifested crates, no 'missing' list, no blocker."""
    *_, a, b, shp = setup(client, auth, db)
    now = db.scalar(select(func.clock_timestamp()))
    for kind, minutes in (("ENROLL", 4), ("RECHECK", 2)):
        db.execute(update(m.SealCheck).where(m.SealCheck.package_id.in_([a["id"], b["id"]]), m.SealCheck.kind == kind)
                   .values(created_at=now - timedelta(minutes=minutes)))
    db.commit()
    for index, crate in enumerate((a, b), start=1):
        loaded = scan(client, auth, shp["id"], crate["token"], f"legacy-load-{index}")
        assert loaded.status_code == 200 and loaded.json()["decision"] == "ACCEPTED", loaded.text
    sid = snap(client, auth, shp["id"]).json()["snapshot_id"]
    task = recover(client, auth, sid).json()["recovery_task_id"]
    found, missing = manifest_labels(db, shp["id"])
    migrate(db, "downgrade", "0009_recovery_records")
    data = record_pdf("legacy 0009 recount")
    sha = hashlib.sha256(data).hexdigest()
    qe = db.scalar(select(m.User.id).where(m.User.username == "qe.ananya"))
    db.execute(text("INSERT INTO evidence (sha256, media_type, byte_size, storage_path, evidence_source, created_by) "
                    "VALUES (:s, 'application/pdf', :n, :p, 'UPLOAD', :u)"), {"s": sha, "n": len(data), "p": f"{sha[:2]}/{sha[2:4]}/{sha}", "u": qe})
    scope = {"locations": ["STAGING_LANE", "TRUCK"], "packages": [found], "note": f"{missing} not found"}
    db.execute(text("INSERT INTO recovery_records (sha256, snapshot_id, task_id, shipment_id, attested_by, disposition, counted_scope, manifest) "
                    "VALUES (:s, :sid, :t, :ship, :u, 'DISCREPANCY_SEGREGATED', CAST(:scope AS jsonb), CAST(:man AS jsonb))"),
               {"s": sha, "sid": sid, "t": task, "ship": shp["id"], "u": qe, "scope": json.dumps(scope), "man": json.dumps(sorted([found, missing]))})
    db.execute(text("UPDATE offline_snapshots SET settled_at = now(), settlement = 'RECOVERED', settled_by = :u WHERE id = :sid"), {"u": qe, "sid": sid})
    db.execute(text("UPDATE segregation_tasks SET status = 'COMPLETED', completed_by = :u, completed_at = now(), completion_reason = 'legacy' WHERE id = :t"),
               {"u": qe, "t": task})
    device = db.get(m.OfflineSnapshot, sid).device_id
    audit.append(db, "qe.ananya", "OFFLINE_DEVICE_RECOVERED", "device", device, "Synthetic 0009 recount",
                 data={"snapshot": sid, "shipment": shp["id"], "task": task, "evidence": [sha]})
    if status:
        db.execute(text("UPDATE shipments SET status = :st WHERE id = :i"), {"st": status, "i": shp["id"]})
    if unload:
        db.execute(text("UPDATE loads SET removed_at = now(), removed_reason = 'pulled' WHERE shipment_id = :i AND package_id = "
                        "(SELECT id FROM packages WHERE label = :l)"), {"i": shp["id"], "l": missing})
    db.commit()
    if revalidate_before_upgrade:
        _accept_replacement(client, auth, db, shp["id"], a if a["label"] == missing else b)
    before = dict(db.execute(text("SELECT counted_scope, manifest FROM recovery_records WHERE sha256 = :s"), {"s": sha}).mappings().one())
    migrate(db, "upgrade", "head")
    after = dict(db.execute(text("SELECT counted_scope, manifest FROM recovery_records WHERE sha256 = :s"), {"s": sha}).mappings().one())
    assert after == before                                                    # the older evidence is never rewritten
    added = list(db.scalars(select(m.SegregationTask).where(m.SegregationTask.dedupe_key.like(f"recount-missing:{sid}:%"))))
    return shp, sid, found, missing, added


def test_upgrade_blocks_a_crate_a_0009_recount_did_not_find(client, auth, db, at_head):
    shp, _, found, missing, added = _legacy_recount(client, auth, db)
    [t] = added
    assert (t.type, t.status, db.get(m.Package, t.package_id).label, t.shipment_id) == ("MANIFEST_DISCREPANCY", "OPEN", missing, shp["id"])
    assert "migration 0011" in t.reason and t.completed_by is None              # no disposition recorded for anyone
    r = close(client, auth, shp["id"])
    assert r.status_code == 409 and "PHYSICAL_TASK_OPEN" in blockers(r)
    assert depart(client, auth, shp["id"]).status_code == 409
    # Resolved the normal way: the crate leaves the manifest, then only a fresh scan reloads it.
    assert client.post(f"{API}/segregation-tasks/{t.id}/complete", json={"reason": "Searched: not found; off the manifest"},
                       headers=auth("qe.ananya")).status_code == 200
    assert manifest_labels(db, shp["id"]) == [found]


def test_upgrade_leaves_a_crate_already_off_the_manifest(client, auth, db, at_head):
    *_, added = _legacy_recount(client, auth, db, unload=True)
    assert added == []


@pytest.mark.parametrize("before_upgrade", [True, False], ids=["before-upgrade", "before-completion"])
def test_legacy_discrepancy_preserves_an_independently_revalidated_load(client, auth, db, at_head, before_upgrade):
    shp, _, _, missing, added = _legacy_recount(client, auth, db, revalidate_before_upgrade=before_upgrade)
    if before_upgrade:
        assert added == []
        assert close(client, auth, shp["id"]).json()["status"] == "CLOSED"
    else:
        [task] = added
        token = db.get(m.Package, task.package_id).token
        new_scan_id = _accept_replacement(client, auth, db, shp["id"], {"id": task.package_id, "token": token})
        assert task.scan_id != new_scan_id
        assert close(client, auth, shp["id"]).status_code == 409
        done = client.post(f"{API}/segregation-tasks/{task.id}/complete",
                           json={"reason": "Synthetic physical review confirms replacement scan"}, headers=auth("qe.ananya"))
        assert done.status_code == 200, done.text
        resolved = db.scalars(select(m.AuditEvent).where(m.AuditEvent.entity_id == task.id,
                              m.AuditEvent.action == "SEGREGATION_TASK_COMPLETED")).one()
        assert resolved.data["active_scan_id"] == new_scan_id and resolved.data["unloaded"] is False
    db.expire_all()
    replacement = db.scalars(select(m.Load).join(m.Scan, m.Scan.id == m.Load.accepted_scan_id)
                             .where(m.Scan.client_event_id == "fresh-post-recount")).one()
    assert replacement.removed_at is None
    assert db.get(m.Package, replacement.package_id).label == missing


@pytest.mark.parametrize("status,kind", [("IN_TRANSIT", "IN_TRANSIT_RECALL"), ("DELIVERED", "NOTIFY_CUSTOMER")])
def test_upgrade_asks_for_carrier_or_consignee_follow_up_after_departure(client, auth, db, at_head, status, kind):
    shp, _, _, missing, added = _legacy_recount(client, auth, db, status=status)
    [t] = added
    assert t.type == kind and t.status == "OPEN" and t.consignee_action["package"] == missing


def test_a_discrepancy_with_no_recorded_scan_removes_the_active_load(client, auth, db):
    """An unbound MANIFEST_DISCREPANCY (an interim 0010 task 0011 could not pin to a proven scan) cannot show that the
    active load is a later one: resolving it takes that load off the manifest, so the crate is rescanned through the gate."""
    *_, a, b, shp = loaded_online(client, auth, db)
    tid = segregation.create(db, type="MANIFEST_DISCREPANCY", dedupe_key="fixture:unbound", reason="Recount did not find it",
                             package_id=a["id"], shipment_id=shp["id"])
    db.commit()
    assert db.get(m.SegregationTask, tid).scan_id is None
    assert close(client, auth, shp["id"]).status_code == 409
    done = client.post(f"{API}/segregation-tasks/{tid}/complete", json={"reason": "Searched: not found"}, headers=auth("qe.ananya"))
    assert done.status_code == 200, done.text
    assert manifest_labels(db, shp["id"]) == [b["label"]]
    resolved = db.scalars(select(m.AuditEvent).where(m.AuditEvent.entity_id == tid, m.AuditEvent.action == "SEGREGATION_TASK_COMPLETED")).one()
    assert resolved.data["unloaded"] is True and "active_scan_id" not in resolved.data
