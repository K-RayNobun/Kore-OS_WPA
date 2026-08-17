# Kore OS Control Center — Frontend Self-Reflection & Upgrade Plan

Date: 2026-07-10
Status: Reflection / proposal (interlocks with `1783712346079-long-mission-engine.md`)
Author perspective: the PWA control center, reflecting on itself

---

## 0. Why this document exists

The backend has committed to a deep upgrade: it is moving from **short-lived,
synchronous, single-mission execution** to a **long-duration engine** with
checkpointing, a priority queue, mission preemption, per-mission budget pools, a
recurring scheduler, graceful tool interruption, and `session_id`-multiplexed IPC.

That is not just a feature list — it is a **change of paradigm**. And the current
PWA was not designed for that paradigm.

Today the control center is an excellent *single-mission viewer*: you launch one
mission, watch one cognition stream, collect its artifacts, and answer one
intervention at a time. It is clean and it works. But the moment the backend can
run three missions at once, pause the low-priority one, resume a crashed one from
a checkpoint, and fire a scheduled mission at 06:00, the current UI silently
breaks its own mental model:

- `missionId` is a **single string**; there is no notion of a fleet.
- The cognition socket **replaces the last frame**; concurrent missions will
  overwrite each other with no `session_id` routing and no scrollback.
- Control is a **single global "Hard Ceiling" boolean**; the backend now has
  per-mission budget, priority, pause/resume, and preemption.
- Interventions are a **single fullscreen overlay**; two missions awaiting a
  human at once cannot both be served.
- There is **no scheduler UI, no checkpoint/interruption visibility, no queue,
  no mission history.**

So this reflection is honest about one thing: **the frontend's job is no longer
"show me the run." It is "let me command a fleet of autonomous agents I trust to
run for hours without me."** The rest of this document reasons from that premise
across three axes the request named — **Control**, **Monitoring**, and **UX** —
plus the architecture and security work that makes them possible.

---

## 1. Refined initial goal

The original goal (kept, lightly sharpened):

> Kore OS TEP is a sovereign, auditable AI-admin engine running inside a hardened
> Alpine container, with a mobile PWA control center, that autonomously decomposes
> missions into tasks and executes them via sandboxed tools (browser automation,
> patching, backups, binary inspection, FFmpeg optimization), streaming real-time
> telemetry/cognition to an operator while supporting live human interventions
> (CAPTCHA/2FA, clarifications) over a Unix-socket-to-WebSocket gateway.

Proposed extension (what the upgrade makes true, and what the PWA must express):

> ...and it does so as a **persistent, multi-mission fleet** the operator commands
> from a phone: missions are **classified at creation by urgency, importance,
> cadence, and duration** (with tags and presets for urgent, important, free-time,
> periodic, and long work), then run for **hours across restarts** via
> checkpoint/resume, and are **prioritized, budgeted, paused, preempted, and
> scheduled** individually according to that classification, while the operator
> retains **calm, auditable, low-friction control from anywhere** — receiving
> **proactive alerts** (push) only when a decision truly needs a human, and
> otherwise trusting the system to keep itself alive, within budget, and within
> policy.

The two added words that reframe everything: **persistent** and **fleet**. The
one added promise: **proactive, respectful attention** — the operator should be
able to put the phone down.

---

## 2. Honest audit of the current frontend

### What is genuinely good (keep and build on)
- Clean token gate with real `auth/verify` and a global **401 → bounce** via a
  custom event (`api.ts`). Good pattern; reuse it for all resilience.
- **Two-socket topology** already implemented (cognition + intervention) with
  **exponential backoff reconnect** and jitter. Solid foundation.
- Intervention overlay already handles **captcha, clarification, awaiting_human**
  polymorphically. The shape is right.
- Artifacts gallery with **inline preview via blob + auth header** (not naive
  `src=`), which correctly respects the token. Nice detail.
- Optimistic budget toggle reconciled by the 3 s poll. Reasonable.

### What breaks under the new paradigm (the real work)
| Area | Current behavior | Why it fails post-upgrade |
|------|------------------|---------------------------|
| Mission model | single `missionId`, `viewMode: write \| monitor` | No fleet, no queue, no concurrency |
| Cognition | latest frame replaces previous, no `session_id` | Concurrent missions interleave/overwrite; no history for hour-long runs |
| Control | one global `ceilActive` boolean | Backend now: per-mission budget pool, priority, pause/resume, preempt |
| Interventions | one overlay at a time | Multiple missions can be `AWAITING_HUMAN` simultaneously |
| Scheduler | none | `task_schedules` (cron/interval) has no UI |
| Checkpoints/interruptions | none | No resume-from-checkpoint, no interruption log, no crash recovery UX |
| Journal | fetched **once on mount**, not mission-scoped, no polling | Stale within seconds; unusable for live multi-mission audit |
| Telemetry | instantaneous values only | No trend, no burn-rate projection, no "when will budget run out" |
| Push | `sw.js` exists but **unused** | The one thing that lets the operator walk away is missing |
| State mgmt | scattered `useState` + prop drilling | Cannot scale to fleet + multiplexed streams cleanly |

---

## 3. The core realignment: from "the run" to "the fleet"

Everything below hangs off one architectural decision:

> **The primary surface becomes a Mission Fleet board, and every stream is keyed by
> `session_id`/`mission_id`.**

Concretely:
- Introduce a normalized client store (Zustand or a typed Context+reducer) holding
  `missions: Record<missionId, Mission>`, `budgetPool`, `schedules`,
  `interventions: Intervention[]` (a **queue**, not a scalar), and `connection`
  health.
- A single **WS manager** owns both sockets, parses typed frames, and **routes by
  `session_id`** into the store. Components subscribe to slices; no component owns
  a socket anymore.
- On every (re)connect, **re-hydrate from REST** (WS has no replay) so a dropped
  socket never leaves stale state.

This single change is the prerequisite for almost every control and monitoring
feature that follows, and it maps directly to backend §4.2 (session multiplexing)
and Phase 8.

---

## 4. Control — extend and deepen

Control is where the gap is widest, because the backend added an entire arbitration
layer the UI cannot touch. Reflection: the operator's power should be **granular,
reversible, and safe on a touchscreen**.

### 4.1 Per-mission lifecycle controls (the headline)
For each mission card: **Pause · Resume · Cancel · Resume-from-checkpoint · Adjust
priority · Allocate/refill budget.** Maps to backend `POST /missions/:id/pause`,
`/resume`, and `resumeFrom`. Every destructive action (Cancel, force-interrupt)
gets a **hold-to-confirm** or slide-to-confirm gesture — never a bare button on a
phone.

### 4.2 Priority & queue management
Render `mission_queue` as an ordered board. Let the operator **reorder priority**
(drag on desktop, stepper on mobile) and *see* preemption happen live ("Mission B
preempted Mission A"). Surface `preempted_by` so the causal chain is legible.

### 4.3 Budget: replace the boolean with a pool
The single most misleading control today is "Hard Ceiling ON/OFF." The backend now
has a **token pool with per-mission allocation, a minimum reserve, and refill**.
The UI should show:
- Pool remaining vs. allocated vs. consumed (stacked bar), with the **10% reserve**
  visibly fenced off.
- Per-mission `budget_allocated / budget_consumed` with a live burn rate.
- **Refill** action (`POST /budget/refill`) and per-mission reallocation.
- The global boolean is **demoted to an emergency brake**: "Pause all
  non-critical." Keep it, but stop pretending it's the whole budget story.

### 4.4 Graceful interruption controls
Expose the new interruption contract to the operator: an **Interrupt** action that
sends the graceful stop (SIGTERM → cleanup), with a countdown showing
`graceful_timeout_ms`, and a clear "force kill" escalation. Show the resulting
`interruption_logs` entry inline so interruption is auditable, not scary.

### 4.5 Recurring scheduler UI (new surface)
Full CRUD over `task_schedules`: name, cron **or** interval, enable/disable,
`next_trigger_at` (rendered in the operator's local tz + relative "in 3h"),
`priority_override`, per-schedule budget, `max_concurrent_runs`, and
`last_status` (SUCCESS/FAILED/**SKIPPED**). Skipped-because-budget must be
visually distinct — it's an operational signal, not a failure. Recurrence is one
facet of the broader **mission taxonomy** — see §11, which unifies periodic,
urgent, important, free-time, and long missions under one attribute model.

### 4.6 Intervention queue, not overlay
Because multiple missions can await a human at once, interventions become a
**stack/queue** with a badge count. The fullscreen overlay serves the top item;
others wait with a "3 missions need you" indicator. Add the missing **rejection
path** (clarification "none of these" / captcha "give up") — currently only
approval is possible (see BACKEND_CONTRACT open question #1).

### 4.7 Free-text clarifications
Clarifications today only support fixed `choices[]`. Add a **free-text answer**
field so the engine can ask open questions ("What's the target filename?"). Needs
a backend contract addition to `jobs/resume` (carry an `answer` string).

---

## 5. Monitoring — extend and deepen

Reflection: monitoring today answers *"what is the agent thinking right now?"* For
an hours-long fleet it must answer *"what happened while I was gone, is anything
wrong, and will it stay healthy?"* — i.e. **history, health, and prediction**.

### 5.1 Cognition with history + session routing
The biggest monitoring regression risk. Change from "replace last frame" to a
**per-mission ring buffer** (e.g. last 500 frames) keyed by `session_id`, with
scrollback, autoscroll-pause-on-scroll-up, and a mission selector. This is
non-negotiable once concurrency exists.

### 5.2 Mission timeline / activity feed
A per-mission chronological feed unifying: state transitions, checkpoints written,
tool executions (start/end/duration), interruptions, budget events, artifacts
produced. This is the **audit spine** ("sovereign, auditable" from the goal) and
makes crash-recovery legible ("resumed from checkpoint @ iteration 42").

### 5.3 Telemetry as trends, not snapshots
Keep a rolling client-side history of `/telemetry` samples and render **sparklines**
for CPU, RAM, and token burn. Compute and show **projected budget exhaustion**
("~2h14m at current burn") — the single most useful number for a long run. Warn
before the pool hits the reserve.

### 5.4 System health header (always visible)
A persistent status strip: engine reachable? both sockets live/reconnecting?
queue depth, active/paused/awaiting counts, pool health. Turns "is it alive?" from
a guess into a glance. Distinguish **stale data** (poll failing) from **zero data**.

### 5.5 Checkpoint & interruption viewers
Read-only lists: latest checkpoint per mission (iteration, timestamp, size) and the
`interruption_logs` (reason, tool, cleanup result). These make the new persistence
layer *trustworthy* by making it *visible*.

### 5.6 Live tool monitor
Which tool is executing, on which mission, elapsed vs. its `graceful_timeout_ms`.
A hung tool becomes obvious instead of mysterious.

### 5.7 Journal fixes
Make decisions/processes **mission-scoped and polled** (or WS-driven), not
fetch-once-on-mount. Link decisions ↔ artifacts ↔ timeline entries by `task_id`.

### 5.8 Notifications / alert center
An in-app log of noteworthy events (budget exhausted, mission failed, schedule
skipped, intervention required) with severity, timestamp, and deep-link to the
relevant mission. This is the on-device twin of push (§7.4).

---

## 6. UX — extend and deepen

Reflection: the current UI is a **single vertical stack of fixed-height panels**
(`h-[400px]`, `h-[300px]`, `w-1/2` splits). That is fine for one screen but it does
not scale to a fleet, and it is fragile on a real phone (small screens, notch, one
thumb). UX must become **navigable, mobile-native, and calm**.

### 6.1 Real navigation (mobile bottom-nav)
Replace the write/monitor toggle with a **bottom tab bar**: **Fleet · Monitor ·
Schedules · Budget · Settings.** Deep-linkable, state persisted across reloads.
The single-screen stack becomes a set of focused surfaces.

### 6.2 Mobile-first responsiveness
Remove hard-coded pixel heights and 50/50 splits; use flex/grid with min-heights,
`dvh` units, and **safe-area insets** for the iOS notch/home indicator. Use
**bottom sheets** for mission detail and controls (thumb-reachable), swipe to
switch missions, larger touch targets, haptics on confirm.

### 6.3 Calm, respectful attention
The whole point of a long-running fleet is that the operator can leave. So:
default to **quiet**; escalate only for true blockers. Distinguish "FYI"
(in-app) from "act now" (push + full-screen). Avoid the constant `animate-pulse`
red bars for non-urgent states — reserve alarm styling for real alarms.

### 6.4 Empty/loading/error/offline states everywhere
Every panel needs the four states. Show a distinct **"gateway unreachable"** banner
(vs. "no data yet"), a **"reconnecting"** chip on both sockets (cognition already
has one — extend to intervention + REST), and **stale timestamps** on polled data.

### 6.5 Fleet board interaction
Cards show: prompt (truncated), state chip, priority, progress (task N/M if
available), budget bar, last cognition line, and quick actions. Tap → detail
bottom sheet. Sort/filter by state and priority.

### 6.6 Quick launch + templates
Prompt console upgrades: launch with **priority + budget + optional schedule** in
one sheet; save **prompt templates** ("weekly health check"); recent prompts.
Turns launching from a bare textarea into a real dispatch action. The full
attribute editor (urgency/importance/recurrence/duration/tags + preset chips +
live Eisenhower preview) is specified in §11.5.

### 6.7 Persist operator context
Remember last tab, last selected mission, cognition scroll position, and pinned
missions across reloads/backgrounding — a PWA gets backgrounded constantly on
mobile.

---

## 7. Cross-cutting: architecture, resilience, security

### 7.1 State + WS manager (foundation)
As in §3: normalized store + single WS manager routing by `session_id`, typed
discriminated frames, and REST re-hydration on reconnect. Everything else is
cheaper once this exists.

### 7.2 Typed API client
Grow `api.ts` into a typed client (one function per endpoint, shared error/401
handling, abortable requests). Kills the repeated `apiFetch(...).json()` boilerplate
and the `any` payloads in `App.tsx`.

### 7.3 Missed-event catch-up
Because the WS has no replay, define a **reconnect protocol**: on socket open,
re-fetch mission list, queue, budget, and pending interventions. Optionally ask
backend for a `since` cursor on the intervention stream (contract addition).

### 7.4 Web Push (finally wire `sw.js`)
This is the feature that makes "put the phone down" real. Needs a small backend
addition (VAPID public key endpoint + subscription store — noted as out-of-scope
in the backend plan §10, so **call it out as a joint dependency**). Frontend:
`pushManager.subscribe()`, store subscription, and drive the intervention overlay
from a notification tap. Push should fire for: intervention required, mission
failed, budget exhausted, schedule skipped.

### 7.5 Sovereignty & security (matches "sovereign" in the goal)
- Token is in `localStorage` plaintext. Add an optional **auto-lock / app PIN or
  biometric (WebAuthn) gate** on resume, and a **session idle timeout**. For a
  panel that can cancel missions and move budget, a re-auth-on-resume is
  proportionate.
- Self-signed TLS is currently a silent failure mode; surface a clear
  "certificate/connection blocked" diagnostic instead of generic "cannot reach."
- Keep all artifact/preview fetches auth-header based (already done — preserve it).

### 7.6 Testing & quality
Add component tests for the intervention queue, budget math, and reconnect/rehydrate
logic (the parts most likely to break silently). Type the WS frames so a backend
shape change is a compile error, not a runtime mis-render.

---

## 8. Backend contract additions this plan requires

To keep both plans interlocked, the frontend needs the backend to expose (several
already implied by the engine upgrade):

1. **`session_id` on all WS frames** (cognition + intervention) — backend §4.2. Hard
   dependency for concurrency.
2. **Mission list + queue endpoints**: `GET /api/v1/missions` (states, priority,
   progress) and `GET /api/v1/queue` (or fold into missions). Needed for the fleet
   board.
3. **Lifecycle endpoints**: pause/resume/cancel already planned (Phase 2/5);
   confirm `resumeFrom` and add **cancel**.
4. **Budget pool read + refill + per-mission reallocation** endpoints — Phase 3.
5. **`task_schedules` CRUD** over REST (backend plan leaves this to gateway/MCP —
   the PWA needs REST) — Phase 6.
6. **Checkpoints + interruption logs read endpoints** for the viewers (§5.5).
7. **`jobs/resume` extensions**: carry `approved:false` (rejection) and an
   `answer` string (free-text clarification) — resolves BACKEND_CONTRACT open Qs
   #1 and the clarification gap.
8. **Push**: VAPID key endpoint + subscription store (§7.4) — currently out of
   scope backend-side; flag as a joint decision.
9. **Intervention `since` cursor** for catch-up on reconnect (§7.3) — nice-to-have.
10. **Mission attribute model + policy endpoint** — accept urgency/importance/tags/
   recurrence/duration/deadline/quiet-hours/alert-policy on create; compute canonical
   priority backend-side; publish weights via `GET /api/v1/policy`; add
   `GET /api/v1/tags` and tag/category/quadrant filtering. Full spec in §11.7.

---

## 9. Phased roadmap (interlocks with backend phases)

The frontend can move in lock-step so each backend phase lands with UI to exercise it.

- **F0 — Foundation (parallel to backend Phase 1):** store + WS manager + typed API
  client + `session_id` routing + REST re-hydrate on reconnect. No visible feature,
  everything downstream depends on it.
- **F1 — Fleet board (backend Phase 2/5):** mission list, state chips, detail bottom
  sheet, pause/resume/cancel/resume-from-checkpoint, bottom-nav.
- **F2 — Cognition history + timeline (backend Phase 2):** per-mission ring buffer,
  scrollback, activity/timeline feed, checkpoint viewer.
- **F3 — Budget pool UI (backend Phase 3):** pool bars, per-mission allocation,
  refill, projected exhaustion, demote global ceiling to emergency brake.
- **F4 — Interruption UX (backend Phase 4):** interrupt controls, countdown,
  interruption-log viewer, live tool monitor.
- **F5 — Priority & preemption (backend Phase 5):** queue reordering, preemption
  visualization.
- **F6 — Scheduler UI (backend Phase 6):** `task_schedules` CRUD surface, plus the
  **mission attribute model & launch sheet** (§11): preset chips, urgency/importance
  steppers with live Eisenhower preview, recurrence/duration/tags, and the
  Eisenhower matrix board view. (Attribute *fields* land earlier with F1's create
  flow; F6 completes the taxonomy-driven scheduling + board views.)
- **F7 — Resilience & telemetry trends (backend Phase 7):** health header,
  sparklines, alert center, stale/offline states everywhere.
- **F8 — Attention layer:** intervention queue, rejection + free-text, Web Push,
  auto-lock/biometric. (The "put the phone down" release.)

---

## 10. Risks, tradeoffs, open questions

| Item | Note / recommendation |
|------|-----------------------|
| Big-bang rewrite risk | Do **F0 first**, then migrate one surface at a time; keep the current single-mission view working until the fleet board replaces it. |
| Frontend outpacing backend | Gate each F-phase on its backend endpoints; use feature flags so UI ships dark until the API exists. |
| Mobile perf with many streams | Cap cognition buffers, virtualize long lists, throttle telemetry history retention. |
| Push complexity/cost | It's the highest-leverage UX win but needs backend VAPID work; if deferred, the in-app alert center (§5.8) is the fallback. |
| Security proportionality | Auto-lock/biometric may annoy for a solo self-hosted panel — make it **opt-in** in Settings, default on for destructive-action re-auth only. |
| Do we keep two sockets or one multiplexed? | Keep two (cognition is high-volume/dumb, intervention is typed/rare) but route both by `session_id`. Matches backend topology. |
| Where does schedule CRUD live? | Needs REST from the gateway; MCP-only is not reachable from the browser. Flag to backend. |

---

## 11. Mission taxonomy, tags & attribute-driven scheduling

This section deepens §4.2 (priority), §4.5 (scheduler), and §6.6 (launch) in
response to a concrete operator need: **missions are not all the same kind.** The
operator wants to declare, at creation time, *what kind of work this is* — and have
the fleet arbiter treat it accordingly, forever, without babysitting.

The named buckets — **periodic (daily/weekly/…)**, **urgent**, **important**,
**free-time**, **long** — are not five separate systems. They are **presets over a
small, orthogonal attribute set**. Model the attributes once; the buckets fall out.

### 11.1 The attribute model (set at creation, editable later)

Every mission (and every `task_schedule`) carries:

| Attribute | Type | Meaning | Drives |
|-----------|------|---------|--------|
| `urgency` | index 0–4 | time-sensitivity ("how soon") | queue priority, alert policy, preemption |
| `importance` | index 0–4 | consequence/value ("how much it matters") | queue priority, preemption protection, starvation guard |
| `recurrence` | `{ kind: none \| interval \| cron, intervalMinutes?, cron?, nextAt? }` | re-execution cadence | scheduler; periodic bucket |
| `duration_class` | `quick \| normal \| long` (+ optional est. minutes) | expected runtime | checkpoint frequency, default budget, preemption expectation, ETA |
| `tags` | `string[]` | free-form labels (`security`, `marketing`, `maintenance`) | filtering, grouping, board views, per-tag budget/policy |
| `category` | derived or explicit | the bucket (see 11.2) | defaults + policy bundle |
| `deadline` | datetime? | hard "must finish by" | urgency aging (see 11.4) |
| `earliest_start` | datetime? | don't run before | scheduling window |
| `quiet_hours` | range? | suppress push in this window unless urgent | alert policy |
| `budget_cap` | tokens? | max spend | budget pool allocation |
| `alert_policy` | `silent \| in-app \| push` (derived, overridable) | how loudly to interrupt the operator | notifications, push |
| `preemptible` | bool (derived) | may be paused for higher work | preemption arbiter |

Two design commitments:
- **Orthogonal, not enumerated.** "Long + urgent + weekly" must be expressible; it
  is just three attributes, not a missing sixth bucket.
- **Everything else is derived.** `category`, `preemptible`, and `alert_policy` are
  computed from the primitives, but each is **overridable** in an advanced panel.

### 11.2 Presets → attribute bundles (the buckets the operator named)

Presets are one-tap chips in the launch sheet that pre-fill attributes; the operator
then fine-tunes. This is how the five named types map down:

| Preset | Attribute bundle | Resulting behavior |
|--------|------------------|--------------------|
| **Urgent** | `urgency=4`, importance user-set, `alert_policy=push`, `preemptible=false` | Runs now, can **preempt** lower work, alerts even in quiet hours |
| **Important** | `importance=4`, `urgency≈1–2`, protected from free-time preemption | Q2 work: scheduled or run on capacity, budget protected, in-app alerts |
| **Free-time** | `urgency=0`, `importance≤1`, `recurrence=none`, `preemptible=true`, `alert_policy=silent` | **Opportunistic**: runs only on spare capacity + surplus budget; first to be paused; never pings you |
| **Periodic** | `recurrence=interval\|cron` (daily/weekly/monthly/custom) | Creates a `task_schedule`; each run inherits the rest of the attributes |
| **Long** | `duration_class=long`, larger default `budget_cap`, `preemptible=true` | Frequent checkpoints, expects preemption/resume, shows progress + ETA |

Presets **compose**: "Weekly security audit" = Periodic(weekly) + Important(4) +
Long. "Optimize old media when idle" = Free-time + Long.

### 11.3 Derived priority — the Eisenhower scoring function

The backend `mission_queue` uses an **integer `priority`**. Rather than make the
operator pick a raw integer, derive it from `urgency` × `importance`:

```
priority = w_u * urgency + w_i * importance + category_bias
```

with the quadrants making the policy legible:

- **Q1 — urgent + important** → highest band; may preempt; push alerts.
- **Q2 — important, not urgent** → high band; protected from free-time preemption;
  prefer scheduling.
- **Q3 — urgent, not important** → mid band; "quick lane," ideally short duration.
- **Q4 — neither (free-time)** → floor band; opportunistic + fully preemptible.

`duration_class` deliberately **does not raise priority** (a long task is not more
important) — it only affects budget default, checkpoint cadence, and ETA. Free-time
sits on a **sub-floor**: it is only eligible when *no* higher-band work is
runnable **and** the budget pool is above its reserve (i.e. spend surplus only).

### 11.4 Arbiter semantics the operator is actually configuring

These are **backend arbiter policies** (Phase 5 priority queue + Phase 6 scheduler),
but the PWA is the surface where the operator declares intent, so name them:

- **Preemption order:** free-time paused first, then Q3, then Q2; Q1 and
  `preemptible=false` are protected.
- **Starvation guard (aging):** a waiting mission's effective urgency rises over
  time (and sharply as its `deadline` nears) so important-but-not-urgent work is not
  starved forever by a stream of urgent trivia.
- **Free-time gating:** run only when higher bands are idle and `pool > reserve`.
- **Quiet hours:** suppress push for non-urgent work in the operator's quiet window;
  urgent still breaks through.
- **Deadline promotion:** as `now → deadline`, urgency is boosted so the task climbs
  bands automatically.

### 11.5 UX — the mission creation sheet

Upgrade the bare textarea (§6.6) into a **launch bottom sheet**:

1. Prompt textarea + **preset chips** (Urgent · Important · Free-time · Periodic ·
   Long) that prefill attributes.
2. **Urgency** and **Importance** steppers with a **live 2×2 Eisenhower preview**
   showing which quadrant the mission lands in as you drag.
3. **Recurrence picker** (none / daily / weekly / monthly / interval / custom cron)
   with a plain-English + relative next-run readout ("next: tomorrow 06:00, in 7h").
4. **Duration estimate** (quick/normal/long or minutes) → shows suggested budget.
5. **Tags** input with autocomplete from existing tags.
6. **Advanced** (collapsed): deadline, earliest-start, quiet-hours, budget cap,
   alert-policy override, preemptible override.
7. A live **Policy summary in plain English**, e.g.
   *"Free-time · opportunistic · preemptible · silent · no repeat"* or
   *"Weekly · important · long · in-app alerts · protected from free-time."*
8. A **computed priority band + budget suggestion** preview (using the same
   published weights the backend uses — see 11.7).

The operator should be able to launch a well-classified mission in **two taps**
(preset + launch) or fully tune it — progressive disclosure.

### 11.6 Fleet board & monitoring implications

- **Filter/group** the fleet board by tag, category, or quadrant.
- **Eisenhower matrix board view** (2×2) as an alternative to the list — missions
  plotted by urgency×importance; a genuinely useful at-a-glance triage surface.
- **Tag chips + quadrant color coding** on every card.
- **Schedules screen** groups periodic missions by cadence with next-run and
  last-status (incl. the important **SKIPPED-because-budget** signal).
- **Alert center + push** honor each mission's `alert_policy` and `quiet_hours`.
- **Per-tag rollups** (optional): budget consumed and mission counts by tag, so the
  operator can see "marketing burned 40% of today's tokens."

### 11.7 Backend contract additions (extends §8)

- Mission create (`POST /missions/start`) accepts the full attribute set:
  `urgency`, `importance`, `tags[]`, `recurrence`, `duration_class`/`estimate`,
  `deadline`, `earliest_start`, `quiet_hours`, `budget_cap`, `alert_policy`,
  `category`.
- **Priority is computed by the backend** from the indices (single source of truth
  for the arbiter). The frontend only **previews** it — so the backend must publish
  the **weights/formula** via a small config endpoint (e.g. `GET /api/v1/policy`)
  or documented constants, to keep preview and reality identical.
- `task_schedules` gains attribute columns (`urgency`, `importance`, `tags`,
  `duration_class`, `alert_policy`, `quiet_hours`) alongside the existing
  `priority_override` and `budget_allocated_tokens`.
- Arbiter policies — **aging/starvation guard, free-time gating, quiet-hours,
  deadline promotion** — are enforced **backend-side**; the PWA configures them,
  the engine honors them.
- `GET /api/v1/tags` (distinct tags) and mission filtering by
  `tag`/`category`/`quadrant` for the board.

### 11.8 Where computation lives (decision)

**Recommendation:** the **backend owns the canonical priority function and the
arbiter**; the frontend sends *semantic attributes* (never a raw priority integer)
and renders a preview from the **same published weights**. This avoids the classic
failure where the UI shows one priority and the engine acts on another. The
attribute model is the contract; the integer priority is an implementation detail
the operator never types by hand.

---

## 12. One-paragraph summary

The backend is turning Kore OS into a persistent, multi-mission fleet engine. The
PWA must stop being a single-mission viewer and become a **calm, mobile-native
fleet command center**: a session-multiplexed store and WS manager underneath; a
fleet board with per-mission pause/resume/cancel/priority/budget control on top;
an **attribute-driven mission taxonomy** (urgency×importance, recurrence, duration,
tags, and presets for urgent/important/free-time/periodic/long) that lets the
operator declare *what kind of work this is* once and have the arbiter honor it
forever (§11); cognition **history** and a per-mission **audit timeline** for
monitoring; a real **budget pool** UI that replaces the misleading global boolean;
a **scheduler** surface; an **intervention queue** with rejection and free-text;
and — the feature that finally lets the operator walk away — **Web Push** plus a
respectful, escalation-aware attention model. Do the foundation (F0) first; ship the
rest in lock-step with the backend's phases.
