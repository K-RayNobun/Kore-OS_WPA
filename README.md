# Kore OS Control Center (web progressive app)

Operator front end of **Kore OS**. It talks to the Kore OS gateway (repository `Kore-OS_TEP`,
Fastify) over REST and two WebSocket rooms, and installs as a progressive web app so the
control panel keeps its shell when the network drops.

## What it does

- **Fleet**: list, filter and sort missions, open one to see its timeline, cognition entries,
  checkpoints and artifacts; pause, resume, cancel, interrupt or re-prioritise it.
- **Monitor**: live telemetry (CPU, RAM, tokens, burn rate) and the engine's cognition stream.
- **Schedules**: create, enable, disable and delete recurring prompts (interval or cron).
- **Budget**: pool state, refill, ceiling toggle.
- **Interventions**: full-screen queue for CAPTCHA, clarification and "awaiting human" requests.

## Requirements

- Node.js 20 or later.
- A reachable Kore OS gateway whose environment allows this app's origin:
  - `KORE_CORS_ORIGIN` (default `http://localhost:5173,http://localhost:3000`) for REST calls,
  - `KORE_PWA_ORIGIN` so the interactive page may be framed by this app.

## Run

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # type-check then production bundle in dist/
npm run preview   # serve dist/
```

At login, enter the gateway origin only (for example `https://kore.example.com:3000`) and the
gateway's core token (`KORE_CORE_TOKEN` on the server). The pair is checked against
`GET /api/v1/auth/verify` before anything is stored.

## Behaviour worth knowing

- **Credentials.** The token is kept in session storage for the tab's lifetime. It is written to
  local storage only when *Remember this device* is ticked. A `401` or a refused live stream
  signs the operator out.
- **Offline commands.** A write that cannot reach the gateway is parked in local storage
  (never the token) and replayed in order when the network returns, each with the same
  `X-Idempotency-Key`, so a command is neither lost nor duplicated.
- **Service worker.** It caches the application shell only. API traffic is never cached.

## Layout

```
src/api.ts          typed gateway client (timeouts, errors, offline queue)
src/ws.ts           WebSocket manager (cognition + intervention rooms)
src/store.ts        observable application state
src/components/     one file per panel
public/sw.js        service worker (shell caching)
```

## Agents tab (managed agent fleet)

The **Agents** tab shows every AI harness the Kore OS administrator manages on
the VPS: registration, last heartbeat, current mission, capabilities and the
skills granted to each agent, plus the shared skill library (skills written by
the operator or learned by agents during missions). New harnesses can be
registered from the tab, and silent agents turn red (`OFFLINE`) then grey
(`DEAD`) automatically from the supervisor's live `harness_event` frames.
