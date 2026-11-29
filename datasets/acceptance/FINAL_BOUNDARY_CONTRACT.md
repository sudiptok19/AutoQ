# Final boundary contract for PR #45

Base `5911cc93ed39beb1135396f11260d1bae3fd28ef`, tree `fcaeea8685b18fee1eef8c58c623cd71a8a1b0e5`. This stacked draft requests the scoped Opus handoff for offline dispatch, strict JSON and the Alembic preflight. The portable regressions are in the [PR #44 acceptance bundle](https://github.com/sudiptok19/AutoQ/blob/2b050f752a55571caca53066d7b0c4fcc405eb96/datasets/acceptance/README.md). The synthetic migration case used the actual 0009 recovery writer from c729a05. On 5911cc9 it retained a missing crate as an active load and reproduced an HTTP 200 departure after upgrade.

## Physical task ownership

- Persist the association between each physical offline conflict and its task in the event transaction. Use `(device_id, seq)` to anchor the event and a unique task reference. A staged `PROVISIONAL_ACCEPT` conflict owns one durable task and its shipment. `ONLINE` and `LOCAL_BLOCK` provenance conflicts may have no physical task. Keep the scan’s event ID globally unique and separate from event-log identity.
- Use a new dedupe namespace backed by the event identity. An opaque task ID also works if the event-to-task association is unique. Keep the task, receipt, device event, checkpoint and outbox atomic. A task ID returned from a duplicate insert must be proven to belong to this event. Replays return the original decision and that task’s current status after exact event validation.
- Preserve old task IDs, reasons and dispositions. Consider both existing key shapes for replay. Require positive evidence of ownership, such as the event’s exact linked scan or a provenance record correlated to the device, event and task. A matching key or two null scan references cannot establish ownership. Where ownership is ambiguous, require explicit reconciliation rather than choosing another shipment’s task.

## JSON request classification

- Follow the pinned framework’s effective request classification. Validate nonempty bodies the framework parses as JSON, including missing or empty Content-Type, application/json and application media types with a +json suffix. Reject ambiguous Content-Type declarations before decoding.
- Reject duplicate members at any depth, nonfinite constants and malformed UTF-8. Forward the original body once to the route. Keep multipart, forms, explicit non-JSON media and bodyless actions on their existing paths.

## Upgrade guard for 0009 recovery records

- Reconstruct missing packages from each historical record’s stored manifest and counted packages. A `missing` field is absent on records the 0009 service wrote. Check whether each missing package still has the active original load before concluding it remains unresolved. Keep already removed or independently revalidated loads separate. A timestamp alone is insufficient where transaction order is ambiguous.
- A fail-closed migration preflight is the smaller initial change. Quiesce writers and reject upgrade with `UNRECONCILED_LEGACY_CARGO`, identifying the recovery, shipment and package that require disposition. Ambiguous data requires explicit review. Keep the migration transactional so the refusal preserves all prior data. A backfill is also acceptable if it adds an open physical blocker linked to the original load and verifies existing task ownership. Never mutate the older recovery evidence or record a physical disposition on behalf of an operator.
- Handle in-transit and delivered records by recorded location. A migration cannot retroactively unload a crate. If an affected shipment already departed, require explicit carrier or consignee follow-up as part of the resolution.

## Acceptance before integration

- Run the two reproduced PR #44 boundaries plus the synthetic populated-0009 upgrade fixture. Check both task types, shipment association, no duplicate tasks on retry, completed-task replay, declared and undeclared JSON, supported request formats and unchanged multipart bytes.
- Reuse the full agreed baseline, diagnostics, keys, R2/FINAL45 and browser groups after the production patch. Confirm new missing-cargo discrepancies still block until disposition and a fresh accepted scan. Rehearse upgrade and rollback with an isolated copy of the preserved physical backup only after the software cases pass.

Opus review requested for the task identity contract, the migration guard and the shared production paths. No original-environment changes are part of this draft.
