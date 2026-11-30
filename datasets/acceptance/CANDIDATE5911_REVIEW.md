# Independent acceptance of PR #45 at 5911cc9

> **Historical candidate report.** Published results and hold instructions below apply to the pinned pre-merge revision. PR #45 later merged into the accepted submission baseline. Use the current submission closeout for release status.


Candidate `5911cc93ed39beb1135396f11260d1bae3fd28ef`, tree `fcaeea8685b18fee1eef8c58c623cd71a8a1b0e5`. Fresh PR #45 pointed to this candidate. PR #44 started at `fa96e02`. The detached candidate checkout had no tracked changes. The portable runner verified the SHA and tree before importing the candidate backend or starting the candidate frontend. Alembic reported `0010_discrepancy_event_scope` as the head.

## Diagnose the reported 19/20

The unmodified `fa96e02` case `replay_preserves_pre_r2_v1_effective_batch_claim` reproduced HTTP 409. The fixture wrote a new row through the API and expected the legacy fallback after changing the declared claim. Decision #37 treats that row as exact. The corrected regression seeds a representative historical row with `claim_exact=false` in the throwaway database and verifies the original explicit-null request returns the original linked scan and decision. It also checks that changing a new `claim_exact=true` row’s claim gets HTTP 409. This fixture verifies the read path and does not substitute for a populated migration.

The broad independent rerun also hit a separate setup failure in `fresh_truck_recheck_allows_one_departure`. A fixture scan saw `SEAL_RECHECK_REQUIRED` before the test attempted departure. The exact cause of the intermittent setup response is unconfirmed. The revised fixture orders the real enrollment and recheck records on the disposable database clock. It still requires two accepted scans, the correct stale-recheck blocker and no departure record, then verifies a fresh recheck allows exactly one departure.

The 20-case rerun passed 19 cases, including the corrected historical replay. The one failed setup control passed after the fixture adjustment. A focused rerun of both adjusted cases passed 2/2. The four additional checks passed 2/4. The mounted scanner passed 1/1. Baseline 12/12, diagnose 5/5, keys 33/33 and the other browser passes are Opus's reported results for this SHA and were not repeated.

## Six corrections

| Gate | Result on the pinned candidate |
| --- | --- |
| Missing manifested cargo | PASS for newly recorded discrepancies. Verified the task blocks close and departure, only quality can resolve it, the old scan replay cannot add back the load, and a fresh accepted scan permits departure. |
| Atomic evidence insert ownership | PASS in both orders. Generic-first left the recovery open. Recovery-first blocked the concurrent generic insert until commit, preserved the recovery attester and bound exactly one record. |
| Concurrent identical blob installation | PASS on Windows. The portable DB-claim and forced read-only file replacement races passed in the independent broad run. |
| Device-scoped event identity | PASS for the original same-ID cross-device case. FAIL for distinct IDs when a device-qualified task key overlaps the ordinary refusal key. The second capture returned no task and replay returned the first shipment’s task. |
| Strict raw JSON | PASS for the existing declared-JSON and strict integer cases. FAIL for duplicate members with no `Content-Type`. Sync returned HTTP 200. FastAPI still parses such bodies as JSON. |
| Scanner null and historical replay | PASS for the mounted scanner test. The wire retained explicit null, reconciliation returned a conflict and load count stayed zero. The backend fixture now distinguishes historical and exact rows. |

## Opus handoff

- **Task identity.** `_conflict_key`, `_conflict_task`, `_provenance_conflict` and `_apply` in [offline scanner service](https://github.com/sudiptok19/AutoQ/blob/5911cc9/backend/app/features/offline_scanner/service.py#L371-L385) share one `offline:` namespace between device-plus-event and event-only keys. A genuine conflict must create and retrieve its own task with the correct shipment. Use a collision-free namespace and validate ownership at replay, preferably by storing the explicit event-to-task association. The old fallback can also match two null scan references across devices. That historical edge is source-reviewed only.
- **Strict ingress.** [`_is_json` and `StrictJsonMiddleware`](https://github.com/sudiptok19/AutoQ/blob/5911cc9/backend/app/core/strict_json.py#L47-L67) validate only declared JSON. Route all bodies FastAPI would decode as JSON through the same strict parser, or require an explicit JSON media type before model decoding. Keep multipart attachment requests working.
- **Migration 0010 source-review finding.** The [upgrade](https://github.com/sudiptok19/AutoQ/blob/5911cc9/backend/alembic/versions/0010_discrepancy_event_scope.py#L29-L37) changes constraints and adds `claim_exact`, but does not flag `0009` recoveries that already documented missing cargo. A deployment upgrading with such records needs a preflight or backfill that preserves a release blocker until the load is reconciled. The original preserved backup is at `0002`, before these records could exist. This was a source review, and the previous backup was not restored into this candidate.

## Run locally

Use the [portable setup](README.md) with the full candidate SHA above. The tests run against disposable PostgreSQL and Chromium.

```sh
python3 "$RUN" --checkout ../autoq-candidate --candidate "$CANDIDATE" --group backend --case 'r2 or final45'
python3 "$RUN" --checkout ../autoq-candidate --candidate "$CANDIDATE" --group backend --case release5911
python3 "$RUN" --checkout ../autoq-candidate --candidate "$CANDIDATE" --group browser-final45 --case 'scanner keeps explicit'
```

Hold merge and original-environment cutover. Fresh disposable databases reached `0010`. The physical-verification backup upgrade and previous-build restoration remain gated on software acceptance.
