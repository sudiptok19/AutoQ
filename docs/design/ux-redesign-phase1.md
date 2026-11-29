# AutoQ-Trace UX redesign — Phase 1: audit, people, architecture, direction

Status: proposal for review. Nothing in the production frontend has changed. The prototypes are isolated at `frontend/proto.html` (see [Phase 2](#phase-2--how-to-view-the-prototypes)).

## How the installed design skills were used

| Skill | How it was used | Limitation |
|---|---|---|
| **Impeccable** (`/impeccable`) | Its Operate-mode rules decided what the visual world may contribute (type, palette, density and one signature move; never the navigation or controls). Its craft floor supplied the bans this audit applies (eyebrow labels, numbered sections, hero-metric tiles, monospace as costume, modal as first thought) and its contrast, state and copy checks. | Its setup runs a launcher that downloads an engine binary on first use. I did not run it without your consent, so `impeccable context`, the `concept-seed` direction roll, `shot` screenshots and the design detector were not used. I followed its documented fallback and read its reference files directly. To enable it, approve the download and run `/impeccable` in a new session. |
| **Emil Kowalski design engineering** (`/emil-design-eng`) | Its animation decision framework set the motion rules. Things seen hundreds of times a shift (scan and inspection verdicts) appear instantly, with no entrance animation. Press feedback is `scale(0.97)`, drawers 220 ms with a strong ease-out, exits faster than entrances. Its hold-to-confirm pattern replaces confirm dialogs for irreversible actions. | None. |
| **Taste** (`design-taste-frontend`) | Its honesty rules: show the real thing on every screen (actual inspection images, real labels and IDs), never invent figures or customers. | It is built for company websites. Its house rules (one section per screen, a hero entrance on every page, hover lifts, award-site "moments") would harm a working tool, so they were not applied. It fits a later AutoQ demo landing page. |
| **animate, review-animations, break-ui, choreograph** | `break-ui` defines the worst-case data each prototype screen must survive (long supplier names, zero items, thousands of rows). `animate` and `review-animations` are applied during the Phase 2 review. | Not yet run as separate passes on production code; that belongs to Phase 3. |

External grounding: ANSI/ISA-101 high-performance HMI practice. It uses neutral grounds, reserves saturated colour for abnormal conditions, and organises displays in a four-level hierarchy from overview down to diagnostics. Warehouse "directed work" on RF scanners also shapes the design: the system tells the worker the next task instead of making them choose from a menu.

## What I observed in the running app

I inspected the rendered app in mock mode as the operator, the dispatcher and the quality manager, on desktop (1440×900) and phone (412×860) screens.

| # | Failure | Evidence |
|---|---|---|
| 1 | **One navigation for everyone, organised by backend module.** Twelve equal items, the same for an operator and a quality manager. Nobody's job is a starting point. | `AppShell.tsx` NAV; every role sees Material, Inspection, 4M, Packing, Dispatch, Trace, Recalls, Drift, 8D, Audit. |
| 2 | **The Overview answers "what does the database contain", not "what should I do".** Nine stat tiles of equal weight with numbered monospace labels (01 Material heats … 05 Open shipments), then large empty panels. | Operator lands on "Quality & dispatch integrity" with no action. |
| 3 | **Material & lots is a wall of serial cards.** 48 identical cards per lot, no search, filter or sort. At realistic volumes (thousands of units per shift) it fails. | `/lots`: one card per unit, status shown only as a coloured dot. |
| 4 | **Inspection makes the worker choose from dropdowns and reads like the policy source code.** The serial is picked from a select. The result area explains "score ≥ reject → REJECT". An operator sees the quality engineer's HOLD review queue they cannot act on. The verdict does not say what to do with the physical part. | `/inspect` as `op.ravi`. |
| 5 | **Packing hides why a unit can't be packed.** Units appear as a grid of struck-through chips; the reason appears only after a click. There's no progress toward the order quantity (order 16 units, package shows 6). | `/packing`. |
| 6 | **The dispatch gate mixes a demo kit into the dispatcher's screen, and explains blocks in cryptography.** An "Adversarial tests — Try to break the gate" panel sits below the dock. A blocked scan reads "SIG_INVALID Ed25519 signature does not match payload", followed by eleven gate rows, most "not evaluated". Nothing says what to do with the crate. | `/dispatch` as `disp.kiran`, forged label. |
| 7 | **Trace is graph-first and hides impact.** A small graph with unreadable labels in a largely empty panel. What's affected and where sits behind "Preview impact", next to six equal stat tiles. | `/trace` as `qm.farhan`. |
| 8 | **The phone scanner has the right structure but speaks system language.** It has one job and bottom tabs, but uses "server-confirmed", "provisional units", "unsynced events". The camera error gives no recovery path. | `/scanner` at 412 px. |
| 9 | **Every page carries the same costume.** Eyebrow labels above every heading, monospace for labels that aren't data, numbered steps, cards inside cards, a grid backdrop, dark by default on a factory floor. | All pages. |
| 10 | **Navigation drops the whole app frame.** A full-screen "Loading…" replaces the shell while a page loads, so you lose your place. | Moving to `/packing`. |
| 11 | **Specialist terms appear without explanation.** CUSUM, σ, kid, "blast radius", "policy interlock", "4M" with no help. | `/spc`, `/trace`, `/dispatch`. |

### Heuristic scores (Nielsen, 0 = absent, 4 = excellent)

| Heuristic | Score | Why |
|---|---|---|
| Visibility of system status | 2 | Verdicts are shown, but there's no shift progress, and loading drops the frame. |
| Match with the real world | 1 | Backend and cryptography vocabulary; no physical instructions. |
| User control and freedom | 2 | Consequential actions use confirm dialogs; some flows have no way back. |
| Consistency and standards | 2 | Same costume everywhere, but every page invents its own layout for decisions. |
| Error prevention | 3 | The backend gates are strong; the UI leaves ineligible items clickable. |
| Recognition rather than recall | 1 | Workers must know serials and module names; there is no "next task". |
| Flexibility and efficiency | 1 | No scan-first input outside the scanner, no keyboard flow, no saved views. |
| Aesthetic and minimalist design | 1 | Everything has equal weight; demo material sits in operational screens. |
| Help users recover from errors | 1 | Errors name codes, not recovery steps. |
| Help and documentation | 1 | Long page subtitles instead of help where it's needed. |

## People, mapped to existing roles

No new backend roles are needed. Plant supervisors map to `quality_manager`, and packing and inspection personnel to `operator`; the current authorization model already separates the actions below.

| Person | Role (existing) | Repeated jobs (frequency) | What they must never miss |
|---|---|---|---|
| Line operator: inspection and packing (Ravi) | `operator` | Inspect the next unit (hundreds a shift). Pack eligible units into the open package (dozens). Seal and label (several). | What to do physically with a HOLD or REJECT part. Why a unit can't be packed. |
| Dispatcher (Kiran) | `dispatcher` | Recheck a seal and scan a crate onto the truck (dozens). Close the manifest and record departure (a few). Use the phone scanner offline at the dock. | A blocked crate stays off the truck. A provisional (offline) load is not authorisation. |
| Quality engineer (Ananya) | `quality_engineer` | Review HOLDs and seal reviews (tens). Log 4M change points (occasional). Investigate drift and draft 8D reports. | Which held items wait on them, and since when. |
| Quality manager / plant supervisor (Farhan) | `quality_manager` | Clear containment. Execute or release recalls. Approve 8D. Watch the plant (daily). | What is affected, what can still be stopped, and what physical actions are still open. |
| Administrator | `admin` | Master data and policies (rare). | Not a frontline persona; kept in a separate Setup area. |

## Information architecture

**Principle: organise around the job, not the database table.** Each role lands on its own work, everyone can find anything by scanning or typing, and evidence is one level down, never on the first screen.

Display hierarchy, following ISA-101's four levels:

1. **Today**: the role's workspace. What needs attention now, the work to continue, shift progress. Nothing here is decorative.
2. **Work area**: a station (inspection, packing, a dock and truck) or a queue (holds, decisions, recalls).
3. **Object**: one canonical page per thing (unit, package, lot, heat, shipment), with its state, what's next and its history.
4. **Evidence**: gate checks, scores and thresholds, signatures, hashes, audit links. Always available to authorised roles, never in the way.

Navigation per role (standard left rail; same component, different items):

| Operator | Dispatcher | Quality engineer | Quality manager |
|---|---|---|---|
| Today | Today | Today | Today |
| Inspect | Dock & trucks | Review queue (holds, seals, obligations) | Decisions (containment, recalls, releases) |
| Pack | Phone scanner | Investigate (trace, drift, 8D) | Investigate (trace, drift, 8D) |
| Find | Find | Find · Materials | Find · Materials · Audit |

**Find** is present everywhere. It accepts a typed or scanned serial, lot, heat, package or shipment code (a USB or Bluetooth wedge scanner types into the focused field) and goes straight to the object page. Material & lots becomes a table explorer with saved views, not a card wall.

## Two directions explored

### A. Shift workspace (task-led)

Each role lands on **Today**: a prioritised list of the work waiting on them, with the next action as the most prominent control. Stations (inspection, packing, dock) are full-height guided flows built around the scan. Every decision renders through one shared component, the instruction band (below). Find is a global field in the top bar.

### B. Find-first hub (object-led)

A command and scan bar is the primary navigation. Every object has one canonical page that shows its state and next action. Queues become saved searches ("units on HOLD", "packages in seal review"). Navigation is minimal: Find, Saved views, Recent.

### Comparison

| | A. Shift workspace | B. Find-first hub |
|---|---|---|
| New user finds the primary action | Strong: the next task is on screen | Weak: must know what to look for |
| Repetitive station work | Strong: guided flows, scan-first | Medium: each object opened separately |
| Expert investigation | Medium | Strong: everything is one search away |
| Scales to thousands of units | Strong, with the table explorer | Strong |
| Fits the existing API | Strong: queues compose from existing endpoints | Strong: exact lookups exist (`/units/{key}`, `/packages/{key}`, `/shipments/{key}`, `/trace`) |
| Implementation cost | Medium-high | Medium |
| Risk | Overview creep, turning back into tiles | Frontline workers stall at an empty search box |

### Selected: A, with B's Find and object pages

Frontline work in this product is directed and repetitive. The operator and the dispatcher do the same few things hundreds of times, and they should never face an empty search box. Experts still get B's strengths: Find is everywhere, and object pages form level 3 of every flow. B alone would serve the judges' demo better than the shift.

## Visual direction

Operate mode: the visual world supplies type, palette, density and one signature move. Navigation and controls stay standard.

- **Ground: light, neutral.** A factory floor is brightly lit and screens are seen at arm's length, often in gloves. Dark mode stays available for the control room. Saturated colour is reserved for meaning (ISA-101):
  - **Red**: blocked or reject. Stop: the item must not move.
  - **Amber**: hold, awaiting a person.
  - **Green**: authorised or pass, shown only at the moment of a decision, never as decoration.
  - **Slate blue**: provisional or unconfirmed (offline decisions); never green, so it can't be mistaken for authorisation.
- **Shell:** a deep graphite rail carries the navigation, so the work area stays calm.
- **Type: Atkinson Hyperlegible Next for the interface, Atkinson Hyperlegible Mono only for identifiers.** The Braille Institute designed these faces so that easily confused characters (0/O, 1/l/I, 5/S, 8/B) stay distinct, and serials like `BRK-2611A-0041` are full of them. One family, a tight scale (14/16/20/28 px), tabular figures for counts.
- **Density by role:** 48 px touch targets and large verdicts on operator and dispatcher stations; 36 px table rows for engineers and managers.
- **Signature move: the instruction band.** Every decision in the product (inspection verdict, packing refusal, dock scan, offline scan, recall) renders as one full-width band with the same anatomy:
  1. **What happened**, in one word: LOAD, BLOCKED, HOLD.
  2. **What to do physically**: "Set the crate aside in the red cage and call Quality."
  3. **Why**, in plain words, one line.
  4. **Evidence**, collapsed: the gate checks and codes.

  Workers learn one pattern once and read it everywhere.
- **Motion (from Emil's skill):**
  - Verdicts appear instantly; colour does the work.
  - Drawers and panels take 220 ms with a strong ease-out; exits are faster than entrances.
  - Buttons press at `scale(0.97)`.
  - Irreversible actions (execute recall, record departure) use hold-to-confirm instead of a modal.
  - Reduced-motion preferences remove all movement but keep colour changes.

## Safety and integrity rules the design keeps

- Offline or provisional results are never shown as authorisation: they render in slate with "Not yet confirmed — sync to confirm".
- Digital quarantine and physical segregation are shown as separate facts. The system holding a unit is not the same as someone moving the crate.
- Statistical drift is a prompt to investigate, never a defect claim: "Suspected drift — parts still pass individually."
- Real and simulated data stay labelled: synthetic fixtures, uncalibrated methods, mock mode.
- Every permission the backend enforces is visible in the UI before the click: a disabled control says who can do it.

## Capabilities the backend does not support today

These improvements need backend work. They are listed separately and are not assumed by the prototypes.

1. **Server-side unit search.** `GET /units` filters only by `lot_id` and caps at 2,000 rows. Filtering by status, heat, package, containment and date, plus pagination, would let the explorer scale past a few thousand units. Until then the prototype's filtering is client-side over the capped set.
2. **Task assignment and ownership.** Segregation tasks and holds have no assignee or "in progress by" field, so two engineers can pick up the same hold.
3. **Station binding.** Inspections carry a `station_id`, but there's no user-to-station assignment, so a station's "next unit" queue can't be scoped to the person working it.
4. **A role "my work" endpoint.** Today's queues can be composed client-side from existing endpoints (inspections, packages, segregation tasks, containments, alerts, shipments), but one endpoint would make the landing page cheaper and consistent.
5. **Unit QR labels.** Packages carry signed QR tokens, but units are identified by serial or passport token. Packing by scanning a unit works only if unit labels carry the serial or passport token.

## Usability targets: how they will be validated, not claimed

| Target | How to measure (Phase 3, with 3 to 5 people per role) |
|---|---|
| Primary action found within 5 seconds | 5-second test on each Today screen: "what would you do first?" |
| Find a component without browsing | Timed task: find unit `BRK-2611A-0041` and its package; count clicks. |
| Routine work after minimal onboarding | Inspect 10 units and pack them with only a one-minute briefing; count assists. |
| Dispatchers understand blocked decisions | Show 5 blocked verdicts; ask what they'd do with the crate. |
| Quality finds affected inventory quickly | Timed task: from a heat code, state what's at the plant, on trucks and delivered. |

## Phase 2 — how to view the prototypes

With the frontend dev server running (`frontend` in `.claude/launch.json`), open `http://localhost:5173/proto.html`. A toolbar switches the role (which changes the navigation and the permissions), the screen, the state (normal, loading, empty, error) and whether the phone scanner is offline. All data is generated prototype data, labelled as such on screen. Code lives in `frontend/proto.html` and `frontend/src/proto/`. The production build only bundles `index.html`, so none of it ships.

### What was checked in the browser (macOS, 1440×900 and 390×844)

- **Operator:** Today leads with "Inspect next unit". Inspection goes scan or suggested unit → capture guidance → a borderline part → HOLD band ("Put it in the amber HOLD tray") → next unit on Enter.
- **Find:** a held serial typed in the top bar opens its unit story, showing that it's held by change point CP-04 and why.
- **Dispatcher:** an altered label gives "Keep off the truck", the physical instruction and a plain reason; the signature code is in the evidence.
- **Offline scanner:** two scans become "Provisional load". After sync, one is confirmed and one becomes "Unload PKG-0005 now".
- **Quality manager:** a trace of H-7781 shows impact by location (64 units at the plant, 16 on a truck, 8 in transit, 8 delivered). Releasing the recall button early cancels; holding executes. Afterwards "held in the system" and "physically dealt with: 0 of 7" are listed separately.
- **Phone width:** no horizontal scroll, and the bottom navigation replaces the rail.

### Critique pass and what changed

| Before | After | Why |
|---|---|---|
| Coloured stripe down the side of each list row | Leading status icon in a tinted circle | Impeccable bans side bars; an icon also stops colour being the only signal |
| Green "Pass" on every table row | Neutral "Pass" with a check; green only in the decision band | ISA-101: colour marks what needs attention |
| "after the today 11:40 change"; "vmc-2" | "after the spindle change on VMC-2 at 11:40 today" | Generated copy was lowercasing a machine ID |
| First-piece note counted the part just recorded ("3 of 5") | Counts the part on screen ("2 of 5") | The note must describe the part in hand |
| Trace button far from its input | Button beside the input | Proximity |
| Left panel on Today stretched to the right column | Panels align to the top | Removes dead space |

### Not verified here

- Real camera scanning: the browser pane blocks camera access.
- Screen-reader output and dark mode.
- Real users: the usability targets above still need measuring.
