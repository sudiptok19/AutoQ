# Independent PR #45 acceptance, c729a05

> **Historical candidate report.** Published results and hold instructions below apply to the pinned pre-merge revision. PR #45 later merged into the accepted submission baseline. Use the current submission closeout for release status.


Candidate `c729a0598d5b1bb416d55bc64632205a736dda73`, tree `b50cae38309cd900d83e005e0ad125aac25465a9`. Decision #36 adds `0009_recovery_records`, an additive table over `0008_spc_reviews`, and the dedicated multipart recovery-record endpoint. A recovery record includes a digest primary key, unique snapshot reference, task and shipment references, attester, counted scope and manifest.

Use the [portable setup](README.md) with the candidate SHA above. The changed tests are in [backend_cases.py](backend_cases.py). The browser checks use [final45-browser.spec.cjs](final45-browser.spec.cjs).

```sh
python3 "$RUN" --checkout ../autoq-candidate --candidate "$CANDIDATE" --group backend --case 'r2 or final45'
python3 "$RUN" --checkout ../autoq-candidate --candidate "$CANDIDATE" --group browser-final45
```

## Results

| Gate | Independent result |
| --- | --- |
| Ten unchanged R2 cases | PASS, 10/10. Includes both online-versus-offline transaction orders, v1 historical replay, the late in-transit instruction and repeated lost scan response. |
| Dedicated attachment and sequential reuse | PASS. Verified the record's snapshot, task, shipment, attester, manifest and counted locations. Reuse left the other recovery and close blocked. |
| Generic upload, unrelated evidence, wrong shipment and wrong task | PASS for the tested nonconcurrent submissions. A dedicated attachment with the other shipment's counts failed. Reusing an already attached digest on a different task on the same shipment also failed and left close blocked. |
| Concurrent identical recovery attachments | PostgreSQL uniqueness PASS when blob installation was ordered. Windows filesystem path FAIL when the same read-only digest file was installed concurrently. One request returned HTTP 500 instead of the controlled refusal. |
| Concurrent generic upload against a dedicated attachment | FAIL. A generic upload won the evidence insert. The attachment still returned HTTP 200 and settled the recovery. |
| Missing manifested crate | FAIL. A discrepancy recount naming a missing crate cleared the recovery while the crate's load survived. The shipment could close and depart with that crate still on the manifest. |
| Duplicate event ID from another device | FAIL. An existing DeviceEvent triggered the device-event global unique key. The losing transaction returned HTTP 500 instead of committing its conflict and checkpoint. |
| Strict raw JSON | PASS for integer type and spelling checks. FAIL for duplicate raw members, which reached sync and were accepted. |
| Explicit v1 null in the scanner | FAIL in Chromium. A queue entry with explicit null became a usable snapshot on the wire. The server returned ACCEPTED and added two units. |
| Recovery UI interruption | PASS in Chromium for both timings. Before receipt, retry completed the pending request without opening another. After commit, the UI refreshed from authoritative state and closed the recovery prompt without uploading again. |

Opus's baseline, diagnose and keys runs were 12/12, 5/5 and 33/33. The independent review targeted changed behavior. The keys source and tests are unchanged from the earlier independently verified run.

## Opus handoff

- **Evidence ownership.** In `offline_scanner/service.py:306–316`, qualification checks the digest before insertion. `core/storage.py:51–62` can lose the evidence insert and silently continue. Require the recovery transaction to own the first evidence insert, with a result that distinguishes a concurrent generic writer. Make identical blob installation idempotent across operating systems. Preserve the losing snapshot and task.
- **Missing loads.** `offline_scanner/service.py:296–323` can complete a discrepancy without reconciling a missing load. `dispatch/service.py` then builds departure from active loads. Leave a release blocker for any missing manifested crate until that crate is located or the manifest is corrected and revalidated.
- **Cross-device events.** `offline_scanner/service.py:607–612` inserts a losing DeviceEvent after deciding the scan conflict. The global ID constraint in `db/models.py:544` aborts the transaction. Keep the scan owner unique and make the losing device outcome and physical task durable or explicitly recoverable without silently stranding its chain.
- **Ingress and scanner.** Decode raw JSON with duplicate-member detection before model validation. In `frontend/src/scanner/offline.ts:32–35` and `Scanner.tsx:176`, preserve field presence. Infer a legacy snapshot only when the original row omitted the field. Keep explicit null on the wire and preserve historical compatibility on already committed events only.
- **Source-review follow-ups.** The fallback at `offline_scanner/service.py:412–417` lacks a historical marker. Recovery form defaults can supply omitted counts and locations. The recount UI builds its package list from scan history rather than current active loads. These paths were reviewed in source and are outside the confirmed runtime results above.

Hold merge and original-environment cutover. The new Alembic head is visible and was applied to disposable test databases. The preserved original backup rehearsal is gated on passing software acceptance.
