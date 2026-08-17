# Kore OS Control Center — Backend Contract (Frontend Assumption)

> **Purpose:** This is the frontend's *assumed* contract with the Core Engine gateway, derived
> verbatim from the shipped frontend code (`src/api.ts`, `src/ws.ts`, `src/store.ts`,
> `src/types.ts`) and the authoritative hand-off memo `1783723407821-PWA-HANDOFF-TO-BACKEND.md`.
> The frontend is a **gracefully-degrading** React/Vite PWA: every `GET` goes through `getJson()`
> which resolves to `null`/`[]` when the endpoint is missing/404/error, so the backend can land
> phases in any order and the UI lights up feature-by-feature.
>
> Legend:
> - **[CONFIRMED]** — implemented on the frontend side (the contract the PWA already honors).
> - **[GAP]** — a backend behavior the PWA depends on but that is not yet confirmed/implemented
>   in the backend, OR a documented risk. These are the items to close.
> - **[REJECTED]** — a rename/change proposed by an upstream plan that was deliberately rejected
>   to avoid breaking the shipped PWA.

The companion PWA↔backend hand-off (`1783723407821`) is authoritative for the WS frame contract and
the endpoint list. This file is the *consolidated, current* contract.

---

## 0. Connection model  **[CONFIRMED]**

- **Gateway base URL** (`baseUrl`): user-entered in the login screen, stored in
  `localStorage["kore_url"]`. All REST calls are rooted here.
- **WebSocket URL**: `baseUrl.replace(/^http/, 'ws') + "/api/v1/stream/<channel>?token=" + encodeURIComponent(token)`.
  - `https://…` → `wss://…`; `http://…` → `ws://…`.
- **CORS**: the PWA assumes the gateway sends CORS headers permitting the PWA origin **and** the
  `X-Kore-Core-Token` request header.
- **Auth header**: `X-Kore-Core-Token: <token>` on **every** REST request **[CONFIRMED]**.
- **WS auth**: same token as query param `?token=<urlencoded>` **[CONFIRMED]**.

---

## 1. Authentication  **[CONFIRMED]**

| Item | Detail |
|------|--------|
| `POST /api/v1/auth/verify` | `GET /api/v1/auth/verify` called on login (`verifyToken`) and on every 3 s refresh; 200 ⇒ token valid, else bounce to login. **[CONFIRMED]** implemented & used. |
| Invalid token | backend returns **401** on any route when `KORE_CORE_TOKEN` is set. `apiFetch` emits `kore:unauthorized` and the PWA bounces to the login screen (`onUnauthorized`) **[CONFIRMED]**. |
| Token storage | `localStorage["kore_token"]` (plaintext). |
| `X-Kore-Core-Token` | required on every REST call **[CONFIRMED]**. |

> **[GAP]** `getJson` swallows non-404 failures into the fallback (`null`/`[]`), so during
> integration a genuinely broken (non-404) endpoint is indistinguishable from "not shipped yet."
> Temporarily log non-404 failures when debugging the integration (see R2 in the plan).

---

## 2. REST endpoints the PWA actually calls

Every endpoint below is called from `src/api.ts`. `GET`s degrade to the fallback shown if the
endpoint is missing.

### 2.1 Shipped / kept working  **[CONFIRMED]**

| Method & path | Frontend use | Success response |
|------|--------------|--------------------|
| `GET /api/v1/telemetry` | every 3 s → gauges/sparklines | `{cpu, ramUsed, ramTotal, inputTokens, outputTokens, burnRate, ceilActive}` (numbers) |
| `POST /api/v1/telemetry/budget` | toggle global brake | 200 |
| `GET /api/v1/auth/verify` | login gate + 3 s refresh | 200/401 |
| `GET /api/v1/decisions` (`?missionId=`) | JournalViewer | `DecisionRecord[]` `{id, thought, action?, execution_logs?}` |
| `GET /api/v1/processes` | JournalViewer | `ProcessRecord[]` `{name, status}` |
| `GET /api/v1/captcha/active` | poll fallback (3 s) | `{id, url}` or `null`/204 |
| `POST /api/v1/jobs/resume` | resolve intervention | 200 (see §4) |
| `GET /api/v1/missions/:id/artifacts` | MissionDetail + gallery | `ArtifactRecord[]` |
| `GET /api/v1/artifacts/download/:id` | download/preview | binary |
| `WS /api/v1/stream/cognition?token=` | cognition frames | `{intent, rationale}` (optionally `{session_id, intent, rationale}`) |
| `WS /api/v1/stream/intervention?token=` | all intervention frames (§4) | `{type, payload}` |

### 2.2 Fleet endpoints expected by the PWA (degrade to `null`/`[]` if absent)

| Method & path | Body / query | Success response | Status |
|------|--------------|--------------------|--------|
| `GET /api/v1/missions` | — | `Mission[]` (§3.2) | **[GAP]** backend must return full shape incl. `attributes` + `latestCheckpointIteration` |
| `POST /api/v1/missions/start` | `{prompt, missionId?, attributes, resumeFrom?}` | `{status:'queued', mission_id?, message?}` | **[GAP]** backend must honor `resumeFrom` (long-mission §4.7) |
| `POST /api/v1/missions/:id/pause` | `{}` | 200 | expected |
| `POST /api/v1/missions/:id/resume` | `{}` | 200 | expected |
| `POST /api/v1/missions/:id/cancel` | `{}` | 200 | **[GAP]** UI has confirm-to-cancel that 404s today |
| `POST /api/v1/missions/:id/interrupt` | `{force?}` | 200 | expected |
| `POST /api/v1/missions/:id/priority` | `{priority}` | 200 | expected |
| `POST /api/v1/missions/:id/budget` | `{tokens}` | 200 | expected |
| `GET /api/v1/budget` | — | `BudgetPool` (§3.3) | expected |
| `POST /api/v1/budget/refill` | `{tokens}` | 200 | expected |
| `GET /api/v1/schedules` | — | `Schedule[]` (§3.4) | expected |
| `POST /api/v1/schedules` | `Partial<Schedule>` | 200 | expected |
| `PATCH /api/v1/schedules/:id` | `Partial<Schedule>` | 200 | expected |
| `DELETE /api/v1/schedules/:id` | — | 200 | expected |
| `GET /api/v1/missions/:id/checkpoints` | — | `CheckpointRecord[]` | expected |
| `GET /api/v1/missions/:id/interruptions` | — | `InterruptionRecord[]` | expected |
| `GET /api/v1/policy` | — | `PolicyConfig` `{weightUrgency, weightImportance, categoryBias, reservePct}` | **[GAP]** not published; PWA uses hardcoded default until shipped |
| `GET /api/v1/tags` | — | `string[]` | **[GAP]** not published; tag autocomplete stays empty until shipped |

> **[GAP]** `startMission` does **not** pass a `missionId` from the UI (the operator can't set it),
> so any idempotency for `POST /missions/start` must be generated client-side. The **service worker**
> now attaches an `X-Idempotency-Key` header to offline-queued mission-start requests (see §5) so a
> Background Sync replay does not create duplicate missions (backend should dedupe on that key).

---

## 3. Domain shapes

### 3.1 `MissionAttributes` (sent on `POST /missions/start`)
```jsonc
{
  "urgency": 0,        // 0–4
  "importance": 0,     // 0–4
  "durationClass": "normal", // "quick" | "normal" | "long"
  "estimateMinutes": 120,   // optional
  "recurrence": { "kind": "none", "intervalMinutes"?: 1440, "cron"?: "0 6 * * *", "nextAt"?: "…" },
  "tags": ["security", "marketing"],
  "category"?: "standard",   // urgent|important|free-time|periodic|long|standard
  "deadline"?: "2026-07-12T06:00:00Z",
  "quietHours"?: { "start": "22:00", "end": "07:00" },
  "budgetCap"?: 80000,
  "alertPolicy"?: "silent"|"in-app"|"push",
  "preemptible"?: true
}
```

### 3.2 `Mission` (`GET /api/v1/missions`)
```jsonc
{
  "missionId": "mission-1699",
  "prompt": "…",
  "status": "RUNNING",   // QUEUED|RUNNING|PAUSED|AWAITING_HUMAN|INTERRUPTED|COMPLETED|FAILED|CHECKPOINTING
  "priority": 42,
  "attributes": { /* §3.1 */ },
  "budgetAllocated"?: 80000,
  "budgetConsumed"?: 1234,
  "tasksTotal"?: 12,
  "tasksDone"?: 3,
  "preemptedBy"?: null, // mission_id that preempted
  "lastCognition"?: "INTENT: …",
  "latestCheckpointIteration"?: 42, // enables "resume from checkpoint"
  "queuedAt"?: "…", "startedAt"?: "…", "completedAt"?: "…"
}
```

### 3.3 `BudgetPool` (`GET /api/v1/budget`)
```jsonc
{
  "totalTokens": 500000,
  "consumedTokens": 120000,
  "reserveTokens": 50000,    // fenced minimum (PWA suggests ~10%)
  "allocations": [{ "missionId": "m1", "allocated": 80000, "consumed": 12000 }],
  "burnRatePerMin"?: 1500,
  "ceilActive"?: false        // legacy global brake only
}
```

### 3.4 `Schedule` (`GET /api/v1/schedules`)
```jsonc
{
  "id": "sched-1",
  "name": "Daily health audit",
  "prompt"?: "Audit system health",
  "cronExpr"?: "0 6 * * *",
  "intervalMinutes"?: 1440,
  "nextTriggerAt"?: "…", "enabled": true,
  "priorityOverride"?: 30, "budgetAllocatedTokens"?: 10000,
  "maxConcurrentRuns"?: 1,
  "lastStatus"?: "SUCCESS"|"FAILED"|"SKIPPED"|"<string>", // SKIPPED when budget-exhausted
  "lastRunAt"?: "…",
  "attributes"?: { /* §3.1 minus prompt */ }
}
```

### 3.5 `PolicyConfig` (`GET /api/v1/policy`) **[GAP]**
```jsonc
{ "weightUrgency": 12, "weightImportance": 10, "categoryBias": { "free-time": -20 }, "reservePct": 0.1 }
```
Until published, the PWA uses a hardcoded default preview.

---

## 4. WebSocket — intervention socket (`/stream/intervention`)  **[CONFIRMED]** (9 frame types handled)

`WsManager.handleIntervention` switches on `type` (with optional `session_id`). Unknown types are
ignored. The **following 9 types are fully handled by the PWA**:

| `type` | `payload` | Frontend action |
|--------|------------|-----------------|
| `state_change` | `{state, mission_id, task_id?}` | patch mission status; if `AWAITING_HUMAN` → enqueue intervention + alert |
| `intervention_request` | `{intervention_type:'captcha'\|'clarification', task_id?, url?, question?, choices?:string[]}` | enqueue (captcha → iframe; clarification → choices **and** free-text) |
| `artifact_manifest` | `{artifacts:[{id, mission_id, filename?, …}]}` | append timeline + artifacts |
| `mission_update` | `{missions:[Mission]}` or partial mission fields | upsert into store |
| `budget_update` | `{pool:BudgetPool}` | replace budget |
| `checkpoint` | `{mission_id, loop_iteration?}` | timeline entry |
| `interruption` | `{mission_id, reason?, tool?, cleanupOk?}` | timeline + alert |
| `tool_execution` | `{mission_id, tool, status}` | timeline |
| `alert` | `{severity:'info'\|'warning'\|'critical', message, mission_id?}` | notification center |

### 4.1 Decision 2 — 5 extra frame types the backend MUST emit  **[GAP]**
The `WsManager` already routes these; **without them the live Fleet board, Budget bar, Timeline, and
Alerts stay dark**. These are required and currently unconfirmed from the backend:
- `mission_update`, `budget_update`, `checkpoint`, `interruption`, `alert` — see the table above.

### 4.2 Telemetry heartbeat (T3, optional enhancement)  **[GAP]**
`WsManager` also handles `telemetry` / `telemetry_heartbeat` frames whose payload is a
`TelemetryMetrics` (or a partial — missing `burnRate`/`ceilActive` are defaulted). Backend should emit
this between the 3 s `/telemetry` polls to keep gauges live. Non-breaking if absent.

### 4.3 Cognition socket (`/stream/cognition`)  **[CONFIRMED]**
Accepts both `{intent, rationale}` (→ `missionId:'global'`) and `{session_id, intent, rationale}`
(→ that mission's cognition history). Emit `session_id` where possible.

### 4.4 Interventions — `POST /api/v1/jobs/resume` body (Decision 1)  **[CONFIRMED / REJECTED]**
**Keep** `POST /api/v1/jobs/resume` with body `{sessionId, approved?, choice?, answer?}`.
**[REJECTED]** do **not** rename to `/intervention/respond` — that would break every CAPTCHA /
clarification the PWA already implements. Backend maps `sessionId`→`taskId` and honors:
```jsonc
{ "sessionId": "42", "approved": true }                         // approve (legacy)
{ "sessionId": "42", "approved": false }                        // NEW: reject / give up
{ "sessionId": "42", "approved": true, "choice": "Link B" }    // clarification choice
{ "sessionId": "42", "approved": true, "answer": "use v2 name" } // NEW: free-text answer
```

### 4.5 Reconnect behavior  **[CONFIRMED]**
`WsManager` reconnects both sockets with exponential backoff (capped, jittered). On intervention
socket recovery it fires `onReconnect` → the PWA **re-hydrates all REST state** (the WS has no replay).
Kill-the-gateway scenario is fully handled on the frontend.

---

## 5. PWA shell & offline (frontend, this repo)

- `public/manifest.json` — name `Kore OS Control Center`, icons `icon-192.png` / `icon-512.png`.
- `public/sw.js` — **rewritten for offline** (T1). App-shell precache (`/`, `/index.html`,
  `/manifest.json`, `/icon-192.png`, `/icon-512.png`) + runtime cache (stale-while-revalidate on
  same-origin `/assets/*`, network-first on `/api/*`). Offline `POST /api/v1/missions/start` requests
  are queued in IndexedDB and replayed on `sync` with an `X-Idempotency-Key` so a reconnect replay
  does not duplicate missions (R3). Web Push/VAPID handlers retained but **not** wired (R4).
- **[GAP]** Web Push is deferred; push is not used to trigger the captcha overlay (the 3 s
  `captcha/active` poll + intervention WS are the live channels).

---

## 6. Field-type invariants (must hold or UI breaks)  **[CONFIRMED]**

- All numeric telemetry fields are JSON **numbers**, not strings; `ramTotal > 0`.
- `id` fields are **strings** (decisions, captcha, missions, schedules).
- Arrays (`decisions`, `processes`, `missions`, `schedules`) are JSON arrays (empty `[]` allowed).
- `captcha/active` pending response is exactly `{ "id": string, "url": string }`; idle is `null` (200)
  or 204. **After `jobs/resume` is accepted, `captcha/active` MUST return `null`** so the overlay
  closes and does not reopen on the next poll.

---

## 7. Backend contract asks (hand off to the backend repo)

- **A1** Keep `POST /api/v1/jobs/resume` body `{sessionId, approved?, choice?, answer?}` (Decision 1).
- **A2** Emit `mission_update`, `budget_update`, `checkpoint`, `interruption`, `alert` WS frames
  (Decision 2).
- **A3** Publish `GET /api/v1/policy` + `GET /api/v1/tags`; add `POST /api/v1/missions/:id/cancel`;
  emit schedule `SKIPPED` when budget-exhausted; persist `missions.attributes` JSON +
  `latest_checkpoint_iteration` so `GET /api/v1/missions` returns the full `Mission` shape; honor
  `resumeFrom` on mission start.
- **A4** `ipc_frame_schema.ts` must cover the `type` discriminator + `session_id` for the §4 frames.

---

*Backend: validate each **[GAP]**; the frontend is ready to consume the above the moment the
endpoints/frames return. No frontend change is required beyond what is already shipped.*
