"""Device-event ↔ physical-task links; blockers for missing cargo in 0009 recount records

Revision ID: 0011_event_task_links
Revises: 0010_discrepancy_event_scope

1. device_event_tasks: the physical task a CONFLICT raised, recorded in the event's own transaction and keyed by the
   event's identity (device_id, seq). A task belongs to at most one event (task_id unique). Replays read only this
   link; nothing is inferred at runtime from dedupe keys. Existing rows are linked only on positive evidence:
     - a refused offline load: the task names the event's own scan (task.scan_id = event.scan_id, non-null), under
       either historical key shape;
     - a provenance conflict (no scan): the task has no scan, and the provenance audit record names this device,
       event id AND sequence.
   A task more than one event could claim is linked to none: those events need explicit reconciliation.
2. Recounts under 0009 raised no missing-cargo task. For each missing crate still manifested on the recorded shipment,
   compare the exact recovery and current accepted scan in the serialized audit chain. A proven later online scan has
   revalidated the load. Otherwise add a blocker at the plant (or a carrier/consignee action after departure).
   Pin plant tasks to the active accepted scan that Quality must review, including open tasks already written by
   0010. Incomplete ordering evidence keeps the blocker. No historical record or physical disposition is rewritten.
"""
import json
import os
import time

import sqlalchemy as sa
from alembic import op

revision = "0011_event_task_links"
down_revision = "0010_discrepancy_event_scope"
branch_labels = None
depends_on = None

_B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


def _task_id() -> str:
    n = (int(time.time() * 1000) << 80) | int.from_bytes(os.urandom(10), "big")
    return "task_" + "".join(_B32[(n >> (5 * i)) & 31] for i in reversed(range(26))).lower()


def upgrade() -> None:
    op.create_table(
        "device_event_tasks",
        sa.Column("device_id", sa.String(40), primary_key=True),
        sa.Column("seq", sa.Integer(), primary_key=True),
        sa.Column("task_id", sa.String(40), sa.ForeignKey("segregation_tasks.id"), nullable=False, unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["device_id", "seq"], ["device_events.device_id", "device_events.seq"]),
    )
    bind = op.get_bind()
    _link_existing(bind)
    _legacy_missing_cargo(bind)


def _link_existing(bind) -> None:
    # Candidate (event, task) pairs on positive evidence only, then keep tasks with exactly one candidate.
    bind.execute(sa.text("""
        WITH candidates AS (
            SELECT de.device_id, de.seq, t.id AS task_id
            FROM device_events de
            JOIN segregation_tasks t
              ON t.dedupe_key IN ('offline:' || de.client_event_id, 'offline:' || de.device_id || ':' || de.client_event_id)
            WHERE de.outcome = 'CONFLICT' AND de.scan_id IS NOT NULL AND t.scan_id = de.scan_id
          UNION
            SELECT de.device_id, de.seq, t.id
            FROM device_events de
            JOIN segregation_tasks t
              ON t.dedupe_key IN ('offline:' || de.client_event_id, 'offline:' || de.device_id || ':' || de.client_event_id)
            WHERE de.outcome = 'CONFLICT' AND de.scan_id IS NULL AND t.scan_id IS NULL
              AND EXISTS (SELECT 1 FROM audit_events a
                          WHERE a.action = 'DEVICE_EVENT_PROVENANCE_MISMATCH' AND a.entity_type = 'device'
                            AND a.entity_id = de.device_id AND a.data->>'client_event_id' = de.client_event_id
                            AND a.data->>'seq' = de.seq::text)
        ), unique_tasks AS (
            SELECT task_id FROM candidates GROUP BY task_id HAVING count(*) = 1
        ), unique_events AS (
            SELECT device_id, seq FROM candidates GROUP BY device_id, seq HAVING count(*) = 1
        )
        INSERT INTO device_event_tasks (device_id, seq, task_id)
        SELECT c.device_id, c.seq, c.task_id FROM candidates c
        JOIN unique_tasks ut ON ut.task_id = c.task_id
        JOIN unique_events ue ON ue.device_id = c.device_id AND ue.seq = c.seq
    """))


def _legacy_missing_cargo(bind) -> None:
    rows = bind.execute(sa.text("""
        SELECT r.sha256, r.snapshot_id, r.shipment_id, r.manifest, r.counted_scope, s.code, s.status, s.vehicle_no,
               (r.counted_scope ? 'missing') AS has_tasks,
               (SELECT min(a.seq) FROM audit_events a
                WHERE a.action = 'OFFLINE_DEVICE_RECOVERED' AND a.entity_type = 'device' AND a.entity_id = sn.device_id
                  AND a.data->>'snapshot' = r.snapshot_id AND a.data->>'shipment' = r.shipment_id
                  AND a.data->>'task' = r.task_id AND a.data->'evidence' = jsonb_build_array(r.sha256)
                HAVING count(*) = 1) AS recount_seq
        FROM recovery_records r JOIN shipments s ON s.id = r.shipment_id
        JOIN offline_snapshots sn ON sn.id = r.snapshot_id AND sn.shipment_id = r.shipment_id
        ORDER BY r.created_at, r.sha256
    """)).all()
    for sha, snapshot_id, shipment_id, manifest, scope, code, status, vehicle, has_tasks, recount_seq in rows:
        counted = set((scope or {}).get("packages") or [])
        for label in sorted(set(manifest or []) - counted):
            load = bind.execute(sa.text("""
                SELECT l.package_id, l.accepted_scan_id, sc.offline,
                       (SELECT min(a.seq) FROM audit_events a
                        WHERE a.action = 'LOAD_ACCEPTED' AND a.entity_type = 'shipment' AND a.entity_id = l.shipment_id
                          AND a.data->>'client_event_id' = sc.client_event_id AND a.data->>'package' = p.label
                        HAVING count(*) = 1) AS scan_seq
                FROM loads l JOIN packages p ON p.id = l.package_id
                LEFT JOIN scans sc ON sc.id = l.accepted_scan_id AND sc.decision = 'ACCEPTED'
                                  AND sc.shipment_id = l.shipment_id AND sc.package_id = l.package_id
                WHERE p.label = :label AND l.shipment_id = :ship AND l.removed_at IS NULL
            """), {"label": label, "ship": shipment_id}).one_or_none()
            if load is None:
                continue
            package_id, scan_id, offline, scan_seq = load
            order_verified = recount_seq is not None and scan_seq is not None
            # A later offline sync proves when the server decided, not when the crate was physically scanned.
            if order_verified and scan_seq > recount_seq and offline is False:
                continue
            key = f"recount-missing:{snapshot_id}:{package_id}"
            if has_tasks:
                # Preserve the 0010 task as a release blocker. Only an earlier, proven scan may be bound to it.
                if order_verified and scan_seq < recount_seq:
                    bind.execute(sa.text("""
                        UPDATE segregation_tasks SET scan_id = :scan
                        WHERE dedupe_key = :key AND type = 'MANIFEST_DISCREPANCY' AND status = 'OPEN' AND scan_id IS NULL
                          AND shipment_id = :ship AND package_id = :pkg
                    """), {"scan": scan_id, "key": key, "ship": shipment_id, "pkg": package_id})
                continue
            where = {"package": label, "shipment": code, "vehicle_no": vehicle, "shipment_status": status, "recovery_record": sha,
                     "origin": "migration 0011: recount recorded under 0009 did not find this crate",
                     "load_order_verified": order_verified}
            if status == "IN_TRANSIT":
                kind, action = "IN_TRANSIT_RECALL", "Contact the carrier: verify whether the crate is aboard; quarantine it on arrival"
                reason = (f"A recovery recount of {code} (record {sha[:12]}) did not find manifested crate {label}, and {code} has since departed "
                          f"on {vehicle}. Contact the carrier to verify whether it is aboard. Recorded by migration 0011 for explicit review.")
            elif status == "DELIVERED":
                kind, action = "NOTIFY_CUSTOMER", "Notify the consignee: verify whether the crate was received; arrange return"
                reason = (f"A recovery recount of {code} (record {sha[:12]}) did not find manifested crate {label}, and {code} was delivered. "
                          f"Notify the consignee to verify receipt. Recorded by migration 0011 for explicit review.")
            else:
                kind = "MANIFEST_DISCREPANCY"
                action = "Verify the crate's location. Resolving removes only the recorded load under review; rescan if found."
                reason = (f"Recovery recount of {code} (record {sha[:12]}) did not find manifested crate {label} on the truck or in staging. "
                          "Recorded under the previous release without a blocker; added by migration 0011 for Quality review.")
                if not where["load_order_verified"]:
                    reason += " The audit record does not establish when the active load was accepted relative to the recount."
                elif offline and scan_seq > recount_seq:
                    reason += " The offline decision followed the recount, but the capture time is unverified."
            bind.execute(sa.text("""
                INSERT INTO segregation_tasks (id, type, dedupe_key, package_id, shipment_id, scan_id, reason, consignee_action)
                VALUES (:id, :type, :key, :pkg, :ship, :scan, :reason, CAST(:action AS jsonb))
                ON CONFLICT (dedupe_key) DO NOTHING
            """), {"id": _task_id(), "type": kind, "key": key, "pkg": package_id, "ship": shipment_id,
                   "scan": scan_id, "reason": reason, "action": json.dumps({"action": action, **where})})


def downgrade() -> None:
    # Tasks added by the upgrade stay (they are open physical blockers); only the links are dropped.
    op.drop_table("device_event_tasks")
