# AutoQ-Trace UX redesign — Phase 3 implementation plan

Status: plan for approval. The direction approved in [Phase 1–2](ux-redesign-phase1.md) is built into the production frontend in bounded batches. Each batch is reviewed and merged only with your approval.

## Ground rules

- **Frontend only.** No backend behaviour changes. API contracts, authorization, inspection decision semantics, dispatch gates, offline sync, signatures, audit integrity and the containment and recall guarantees are reused exactly as they are. Logic is moved, never rewritten: the hooks, API calls and `scanner/offline.ts` stay; only the presentation changes.
- **URLs stay the same** (`/inspect`, `/dispatch`, `/scanner`, `/trace` …), so bookmarks, the PWA start URL and e2e routes keep working. New routes are added only where needed (for example `/find`).
- **One batch per branch.** Each batch branches from `main`, ends green, and merges only on your approval. Nothing half-migrated reaches `main`: a page switches to the new design only when its batch is complete.
- **The classic UI stays reachable until sign-off.** Each rebuilt page keeps its previous version at `?ui=classic` until the last batch. That protects the hackathon demo if something regresses close to the date.
- **Reduced motion, keyboard and contrast** are checked in every batch, not left for the end.

## Coordination with Astra (needed before Batch 2)

Astra's acceptance specs drive the UI by exact text. These names must either stay stable or be renamed together with Astra, in the same window:

| Kept exactly (safety-critical, already learned) | Planned to change (to be agreed with Astra) |
|---|---|
| "Recover lost device…", "Recover and attach recount", "Attach record and settle", "Attach recount record…" | "PROVISIONAL · LOAD" → "Provisional load" (Batch 3, phone scanner) |
| "Download signed snapshot", "Snapshot verified", "Setup", "Queue", "Sync N event(s)" | The dispatch "Paste any AQ1.… token" field moves into a folded "Demo tools" section (Batch 2; our specs only) |
| "Close manifest", "Record disposition", "Sign in" | — |
| The "Truck" and "Staging lane" checkbox labels, the "Phone dropped…" reason placeholder | — |
| **Batch 2 decision:** "LOAD ACCEPTED" / "LOAD BLOCKED" stay as the instruction band's headline word. It's a clear verdict; the band adds the physical instruction and the plain reason below it. The `crate-<label>` test ids, the crates' "Scan" buttons and the truck picker as the page's first dropdown are kept too. | — |

I'll send Astra this list when Batch 2 starts, so their acceptance bundle can move in the same window. Our own e2e specs (`e2e/tests/live`) are updated inside each batch.

## Batches

| # | Batch | What changes | Reuses | Size |
|---|---|---|---|---|
| 0 | **Foundations** | New tokens in `index.css`: neutral light ground, semantic colours, dark variant kept for the control room. Self-hosted Atkinson Hyperlegible Next and Mono (`public/fonts`), so the offline scanner never depends on Google Fonts. Shared components move from the prototype: instruction band, quality words, hold-to-confirm, drawer, skeleton, empty, error and restricted states, scan field. A reason-code → plain-language table (`lib/reasons.ts`), with a test that fails if a backend reason code has no entry. The grid backdrop and eyebrow labels are removed. | `components/ui.tsx`, `domain.tsx` | M |
| 1 | **Frame, navigation and Find** | Role-based navigation in `AppShell.tsx`, with a mobile bottom bar. The frame stays visible while a page loads (fixes the full-screen "Loading…"). Global Find: resolves serial, package, shipment and truck through `/units/{key}`, `/packages/{key}` and `/shipments/{key}`, and lot or heat through `/trace`. | Existing routes, `useAuth().can` | M |
| 2 | **Dispatch gate and reconciliation** | Truck-first dock page: manifest progress, a large scan field, the instruction band mapped from `ScanDecision.reasons` and `checks`, gate checks as evidence, and hold-to-confirm departure. The "adversarial tests" move to a Demo tools area shown only in mock mode or to admins. The recovery and recount dialog (#45) is restyled, keeping its names. | Dispatch queries and mutations, recovery flow | L |
| 3 | **Phone scanner** | Same three tabs. Plain counts ("16 of 24 confirmed on the truck", "2 waiting to sync"). Provisional results in slate with a dashed edge. Conflicts after sync become physical instructions. Camera-blocked recovery with manual entry. **No change** to the queue, hashing, snapshot or sync logic. | `scanner/offline.ts`, `scanner/store.ts`, sync code | M |
| 4 | **Inspection station** | Scan or one-tap next unit (next uninspected unit in the lot), capture guidance, instruction band from `Verdict` + `reasons` + `issuance_blockers`, quality-gate failure as "retake" (nothing recorded), Space and Enter shortcuts, and evidence in a drawer. The HOLD review queue moves to the engineer's Today screen. | Capture, upload and camera code, inspection mutation | L |
| 5 | **Packing** | Order progress, a package filling slot by slot, scan to add, and ready-to-pack list. Refusals come from `Eligibility.blockers` through the reasons table. Then seal check and label. | Package APIs, seal enrolment, QR label | M |
| 6 | **Trace and recall** | Impact first from the recall preview (`RecallImpact`: at the plant, loaded, in transit, delivered), with the action for each. Readable genealogy lanes, with the current graph kept as an "explore" view for large traces. Reason plus hold-to-confirm execute. "Held in the system" separated from physical segregation tasks. | `/trace`, `/recalls` preview and execute, segregation tasks | L |
| 7 | **Materials explorer** | Replaces the serial-card wall: virtualized table, saved views, filters, grouping, unit drawer from `/units/{key}/detail`. Honest about the API cap: "Showing the first 2,000 units; narrow by lot to see more." | `/units`, `/lots`, `/heats`, unit detail | M |
| 8 | **Today workspaces** | Operator, dispatcher, engineer and manager landing pages, composed client-side from existing endpoints: inspections, packages, segregation tasks, containments, alerts, shipments and offline authorizations. Plant status strip for the manager. | `/dashboard/summary` and the lists above | M |
| 9 | **Investigation and records** | 4M containment, drift monitor, 8D reports and audit record, brought into the system with plain-language explanations ("suspected drift — parts still pass individually"; audit rows in sentences, with hashes as evidence). These weren't prototyped: each starts with a short screenshot review before its build. | Containment, SPC, reports and audit pages | L |
| 10 | **Hardening and sign-off** | Accessibility pass (keyboard, focus, contrast, screen-reader names), responsive pass (390, 768, 1024, 1440), reduced-motion pass, an `impeccable critique` and Emil review across every page, and removal of `?ui=classic` and the prototype folder. | — | M |

Sizes: S is under half a day, M about a day, L about two days of work plus verification.

**Why this order:**
- The dispatch gate and scanner come first after the foundations. They're the most safety-critical screens and the centre of the demo.
- Today comes late because it summarises work from every other page.
- Investigation pages come last because they're used least on the floor and weren't prototyped.

## Verification in every batch

1. Typecheck, frontend unit tests, backend suite (unchanged, as a regression guard).
2. Live e2e suite, updated in the same batch, plus Astra's acceptance runner groups for the affected areas.
3. Screenshots at 390 px and 1440 px for each role that can open the page, plus the loading, empty, error and restricted states.
4. Each critical flow clicked through end to end in the live app, not only mock mode: inspection verdicts, a dispatch block, an offline sync with a conflict, recall execute and release.
5. An Emil-format review table and an Impeccable critique of the batch's pages before it's marked done.

A batch is "done" only when its screens have been looked at, not when the tests pass.

## Not included (needs backend work; reported in Phase 1)

Server-side unit search and paging, task assignment, station binding, a single "my work" endpoint, and unit QR labels. The plan works without them. Where their absence shows (the 2,000-unit cap), the UI says so plainly.

## Decisions needed from you

1. **The freeze:** this is feature work on the frontend. Please confirm it with Astra before Batch 0 merges.
2. **Classic fallback:** keep `?ui=classic` until sign-off (recommended), or replace pages outright.
3. **Impeccable's engine download:** allowing it enables its screenshot and detector checks during review. Optional.
