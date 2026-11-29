"""Manifest discrepancy tasks; device-event ids unique per device

Revision ID: 0010_discrepancy_event_scope
Revises: 0009_recovery_records

- segregation_tasks.type gains MANIFEST_DISCREPANCY: a recount that did not find a manifested crate leaves one open per
  crate, blocking close and departure until a quality engineer or manager records it located or removed from the manifest.
- device_events.client_event_id was globally unique, so a second device reusing another device's id aborted the losing
  transaction (HTTP 500) and rolled back its conflict. Ownership of a scan stays global (scans.client_event_id is still
  unique); a device's event log is keyed per device: (device_id, client_event_id).
- device_events.claim_exact marks rows whose stored snapshot claim is exactly what the device sent. Rows recorded before
  this revision are false: an earlier server may have stored the batch snapshot in place of a v1 explicit null, and
  only those historical rows may be replayed with that substitution. Rows from now on default to true.

Additive and data-preserving: every existing row satisfies the narrower per-device key.
"""
import sqlalchemy as sa
from alembic import op

revision = "0010_discrepancy_event_scope"
down_revision = "0009_recovery_records"
branch_labels = None
depends_on = None

OLD_TYPES = "('REMOVAL_REQUIRED', 'SEGREGATION_REQUIRED', 'IN_TRANSIT_RECALL', 'NOTIFY_CUSTOMER', 'DEVICE_RECONCILIATION')"
NEW_TYPES = "('REMOVAL_REQUIRED', 'SEGREGATION_REQUIRED', 'IN_TRANSIT_RECALL', 'NOTIFY_CUSTOMER', 'DEVICE_RECONCILIATION', 'MANIFEST_DISCREPANCY')"


def upgrade() -> None:
    op.drop_constraint("ck_type", "segregation_tasks")
    op.create_check_constraint("ck_type", "segregation_tasks", f"type IN {NEW_TYPES}")
    op.create_unique_constraint("uq_device_events_device_client_event", "device_events", ["device_id", "client_event_id"])
    op.drop_constraint("device_events_client_event_id_key", "device_events", type_="unique")
    # Adding a column with a default fills existing rows without firing the immutability trigger.
    op.add_column("device_events", sa.Column("claim_exact", sa.Boolean(), server_default=sa.text("false"), nullable=False))
    op.alter_column("device_events", "claim_exact", server_default=sa.text("true"))


def downgrade() -> None:
    op.drop_column("device_events", "claim_exact")
    # Refuses (unique violation) if two devices have recorded the same event id since the upgrade: those rows are
    # immutable device history, so the downgrade does not delete them.
    op.create_unique_constraint("device_events_client_event_id_key", "device_events", ["client_event_id"])
    op.drop_constraint("uq_device_events_device_client_event", "device_events", type_="unique")
    op.execute("DO $$ BEGIN IF EXISTS (SELECT 1 FROM segregation_tasks WHERE type = 'MANIFEST_DISCREPANCY') THEN "
               "RAISE EXCEPTION 'MANIFEST_DISCREPANCY tasks exist; downgrade would lose release blockers'; END IF; END $$")
    op.drop_constraint("ck_type", "segregation_tasks")
    op.create_check_constraint("ck_type", "segregation_tasks", f"type IN {OLD_TYPES}")
