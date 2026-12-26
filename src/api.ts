// ── Typed API client (§7.2) ─────────────────────────────────────────────────
// One function per gateway endpoint. Shared 401 handling + graceful degradation:
// endpoints the backend has not shipped yet resolve to null/[] instead of
// throwing, so the UI ships "dark" until the API exists (§9).
//
// Every request has a deadline. A write that fails because the gateway cannot be
// reached is parked in a local queue (never the token) and replayed with the
// same idempotency key, so a flaky link neither loses nor duplicates a command.

import type {
  TelemetryMetrics, Mission, MissionStartResponse, MissionAttributes,
  BudgetPool, Schedule, ArtifactRecord, DecisionRecord, ProcessRecord,
  CheckpointRecord, InterruptionRecord, PolicyConfig, ResolveInterventionRequest,
  HarnessRecord, SkillRecord,
} from './types';
import { recordOk } from './sync';

import { storeApi } from './store';

import { emitUnauthorized } from './events';
export { emitUnauthorized, onUnauthorized } from './events';

export interface ApiCtx {
  baseUrl: string;
  token: string;
}

/** Error raised when the gateway answered but refused the request. */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const REQUEST_TIMEOUT_MS = 15000;
const OFFLINE_QUEUE_KEY = 'kore_offline_queue';

interface QueuedWrite {
  idempotencyKey: string;
  path: string;
  method: string;
  body: unknown;
}

function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `w-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Validates the gateway address typed at login and returns its origin. */
export function normalizeGatewayUrl(input: string): string {
  const raw = input.trim();
  if (!raw) throw new Error('Adresse de la passerelle requise');
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try { url = new URL(candidate); } catch { throw new Error('Adresse de passerelle invalide'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Seules les adresses http:// et https:// sont acceptées');
  }
  if (url.username || url.password) throw new Error("Les identifiants intégrés à l'adresse sont refusés");
  const path = url.pathname.replace(/\/+$/, '');
  // The gateway serves its API at its root; a typed sub-path is almost always a paste error.
  if (path) throw new Error("Indiquez l'origine seule de la passerelle (sans chemin), ex. https://kore.example.com:3000");
  return url.origin;
}

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { message?: unknown; error?: unknown };
    const text = data.message ?? data.error;
    if (typeof text === 'string' && text.trim()) return text.trim().slice(0, 300);
  } catch { /* not JSON */ }
  return `La passerelle a répondu ${res.status}`;
}

/** Throws an ApiError carrying the gateway's own message when the call was refused. */
export async function ensureOk(res: Response): Promise<Response> {
  if (res.ok || res.status === 202) return res;
  throw new ApiError(res.status, await readErrorMessage(res));
}

interface FetchOpts {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export async function apiFetch(ctx: ApiCtx, path: string, opts: FetchOpts = {}): Promise<Response> {
  const headers: Record<string, string> = { 'X-Kore-Core-Token': ctx.token, ...(opts.headers || {}) };
  let body: BodyInit | undefined;
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const method = opts.method || 'GET';
  const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  let idempotencyKey: string | undefined;
  if (isWrite) {
    // The gateway only stores the key for mission creation; sending it everywhere costs nothing.
    idempotencyKey = headers['X-Idempotency-Key'] || newIdempotencyKey();
    headers['X-Idempotency-Key'] = idempotencyKey;
  }

  try {
    const res = await fetchWithTimeout(`${ctx.baseUrl}${path}`, {
      method,
      headers,
      body,
      signal: opts.signal,
    });
    if (res.status === 401) {
      emitUnauthorized();
      throw new ApiError(401, 'Unauthorized');
    }
    return res;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (opts.signal?.aborted) throw err;
    if (!isWrite) {
      throw new ApiError(0, 'Passerelle injoignable');
    }
    // Offline: park the write and answer like a gateway that accepted it for later.
    queueOffline(ctx, { idempotencyKey: idempotencyKey!, path, method, body: opts.body });
    return new Response(JSON.stringify({ status: 'queued_offline', idempotency_key: idempotencyKey }), {
      status: 202,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

function fetchWithTimeout(url: string, init: RequestInit & { signal?: AbortSignal }): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('timeout')), REQUEST_TIMEOUT_MS);
  const outer = init.signal;
  if (outer) {
    if (outer.aborted) controller.abort(outer.reason);
    else outer.addEventListener('abort', () => controller.abort(outer.reason), { once: true });
  }
  return fetch(url, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}

function loadQueue(): QueuedWrite[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

function saveQueue(items: QueuedWrite[]) {
  try { localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items)); } catch { /* storage full */ }
  storePending();
}

/** Exposes the queue depth so the UI can show that commands are waiting for the network. */
function storePending() {
  storeApi.setPendingSync(loadQueue().length);
}

function queueOffline(_ctx: ApiCtx, item: QueuedWrite) {
  const items = loadQueue();
  if (!items.some((x) => x.idempotencyKey === item.idempotencyKey)) items.push(item);
  // Oldest commands are replayed first; a very long queue is truncated rather than grown without bound.
  saveQueue(items.slice(-100));
}

/** Replays parked writes in order. A request the gateway definitively refused is dropped. */
export async function replayOfflineQueue(ctx: ApiCtx): Promise<{ replayed: number; dropped: number }> {
  const items = loadQueue();
  let replayed = 0;
  let dropped = 0;
  for (const item of items) {
    try {
      const res = await apiFetch(ctx, item.path, {
        method: item.method,
        body: item.body,
        headers: { 'X-Idempotency-Key': item.idempotencyKey },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (res.status === 202) continue; // still offline: stays queued, tried again later
      replayed++;
    } catch (err) {
      // 4xx (other than 429) means the command itself is invalid: retrying it forever would be wrong.
      if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 429) dropped++;
      else continue;
    }
    saveQueue(loadQueue().filter((x) => x.idempotencyKey !== item.idempotencyKey));
  }
  return { replayed, dropped };
}

/** GET that returns typed JSON or `fallback` when the endpoint is missing/failing. */
async function getJson<T>(ctx: ApiCtx, path: string, fallback: T): Promise<T> {
  try {
    const res = await apiFetch(ctx, path);
    if (!res.ok) return fallback;
    if (res.status === 204) return fallback;
    const data = (await res.json()) as T;
    recordOk(path); // successful read — remember this endpoint is alive
    return data;
  } catch (err) {
    if (err instanceof Error && err.message === 'Unauthorized') throw err;
    return fallback;
  }
}

// ── Auth ────────────────────────────────────────────────────────────────────
export async function verifyToken(ctx: ApiCtx): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(`${ctx.baseUrl}/api/v1/auth/verify`, {
      headers: { 'X-Kore-Core-Token': ctx.token },
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** One-time 60 s ticket: the WS handshake carries it instead of the real token. */
export async function fetchWsTicket(ctx: ApiCtx): Promise<string | null> {
  try {
    const res = await fetchWithTimeout(`${ctx.baseUrl}/api/v1/auth/ws-ticket`, {
      method: 'POST',
      headers: { 'X-Kore-Core-Token': ctx.token },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { ticket?: string };
    return typeof body.ticket === 'string' && body.ticket ? body.ticket : null;
  } catch {
    return null;
  }
}

// ── Telemetry & budget ───────────────────────────────────────────────────────
export function getTelemetry(ctx: ApiCtx): Promise<TelemetryMetrics | null> {
  return getJson<TelemetryMetrics | null>(ctx, '/api/v1/telemetry', null);
}

export function toggleCeiling(ctx: ApiCtx): Promise<Response> {
  return apiFetch(ctx, '/api/v1/telemetry/budget', { method: 'POST', body: {} });
}

export function getBudgetPool(ctx: ApiCtx): Promise<BudgetPool | null> {
  return getJson<BudgetPool | null>(ctx, '/api/v1/budget', null);
}

export function refillBudget(ctx: ApiCtx, tokens: number): Promise<Response> {
  return apiFetch(ctx, '/api/v1/budget/refill', { method: 'POST', body: { tokens } });
}

export function reallocateMissionBudget(ctx: ApiCtx, missionId: string, tokens: number): Promise<Response> {
  return apiFetch(ctx, `/api/v1/missions/${encodeURIComponent(missionId)}/budget`, { method: 'POST', body: { tokens } });
}

// ── Missions & fleet ─────────────────────────────────────────────────────────
export function getMissions(ctx: ApiCtx): Promise<Mission[]> {
  return getJson<Mission[]>(ctx, '/api/v1/missions', []).then((d) =>
    Array.isArray(d) ? d : ((d as { missions?: Mission[] }).missions ?? []),
  );
}

export async function startMission(
  ctx: ApiCtx, prompt: string, attributes: MissionAttributes, missionId?: string, resumeFrom?: string,
): Promise<MissionStartResponse> {
  const body: Record<string, unknown> = { prompt, missionId, attributes };
  if (resumeFrom !== undefined) body.resumeFrom = resumeFrom;
  const res = await apiFetch(ctx, '/api/v1/missions/start', {
    method: 'POST',
    body,
  });
  await ensureOk(res);
  return (await res.json()) as MissionStartResponse;
}

export function pauseMission(ctx: ApiCtx, id: string): Promise<Response> {
  return apiFetch(ctx, `/api/v1/missions/${encodeURIComponent(id)}/pause`, { method: 'POST', body: {} });
}

export function resumeMission(ctx: ApiCtx, id: string): Promise<Response> {
  return apiFetch(ctx, `/api/v1/missions/${encodeURIComponent(id)}/resume`, { method: 'POST', body: {} });
}

export function cancelMission(ctx: ApiCtx, id: string): Promise<Response> {
  return apiFetch(ctx, `/api/v1/missions/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: {} });
}

export function interruptMission(ctx: ApiCtx, id: string, force = false): Promise<Response> {
  return apiFetch(ctx, `/api/v1/missions/${encodeURIComponent(id)}/interrupt`, { method: 'POST', body: { force } });
}

export function setMissionPriority(ctx: ApiCtx, id: string, priority: number): Promise<Response> {
  return apiFetch(ctx, `/api/v1/missions/${encodeURIComponent(id)}/priority`, { method: 'POST', body: { priority } });
}

// ── Artifacts ─────────────────────────────────────────────────────────────────
export function getMissionArtifacts(ctx: ApiCtx, missionId?: string): Promise<ArtifactRecord[]> {
  const path = missionId ? `/api/v1/missions/${encodeURIComponent(missionId)}/artifacts` : '/api/v1/artifacts';
  return getJson<ArtifactRecord[]>(ctx, path, []).then((d) =>
    Array.isArray(d) ? d : ((d as { artifacts?: ArtifactRecord[] }).artifacts ?? []),
  );
}

/** Downloads an artifact through the authenticated client (a plain link would get a 401). */
export async function downloadArtifact(ctx: ApiCtx, a: ArtifactRecord): Promise<void> {
  const path = a.downloadUrl && a.downloadUrl.startsWith(`${ctx.baseUrl}/`)
    ? a.downloadUrl.slice(ctx.baseUrl.length)
    : `/api/v1/artifacts/download/${encodeURIComponent(a.id)}`;
  const res = await ensureOk(await apiFetch(ctx, path));
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = a.filename || a.id;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

// ── Audit / monitoring ─────────────────────────────────────────────────────────
export function getDecisions(ctx: ApiCtx, missionId?: string): Promise<DecisionRecord[]> {
  const path = missionId
    ? `/api/v1/missions/${encodeURIComponent(missionId)}/decisions`
    : '/api/v1/decisions';
  return getJson<DecisionRecord[]>(ctx, path, []);
}

export function getProcesses(ctx: ApiCtx): Promise<ProcessRecord[]> {
  return getJson<ProcessRecord[]>(ctx, '/api/v1/processes', []);
}

export function getCheckpoints(ctx: ApiCtx, missionId: string): Promise<CheckpointRecord[]> {
  return getJson<CheckpointRecord[]>(ctx, `/api/v1/missions/${encodeURIComponent(missionId)}/checkpoints`, []);
}

export function getInterruptions(ctx: ApiCtx, missionId?: string): Promise<InterruptionRecord[]> {
  const path = missionId
    ? `/api/v1/missions/${encodeURIComponent(missionId)}/interruptions`
    : '/api/v1/interruptions';
  return getJson<InterruptionRecord[]>(ctx, path, []);
}

// ── Scheduler ─────────────────────────────────────────────────────────────────
export function getSchedules(ctx: ApiCtx): Promise<Schedule[]> {
  return getJson<Schedule[]>(ctx, '/api/v1/schedules', []).then((d) =>
    Array.isArray(d) ? d : ((d as { schedules?: Schedule[] }).schedules ?? []),
  );
}

export function createSchedule(ctx: ApiCtx, s: Partial<Schedule>): Promise<Response> {
  return apiFetch(ctx, '/api/v1/schedules', { method: 'POST', body: s });
}

export function updateSchedule(ctx: ApiCtx, id: string, s: Partial<Schedule>): Promise<Response> {
  return apiFetch(ctx, `/api/v1/schedules/${encodeURIComponent(id)}`, { method: 'PATCH', body: s });
}

export function deleteSchedule(ctx: ApiCtx, id: string): Promise<Response> {
  return apiFetch(ctx, `/api/v1/schedules/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// ── Interventions ──────────────────────────────────────────────────────────────
export function getActiveCaptcha(ctx: ApiCtx): Promise<{ id: string; url: string } | null> {
  return getJson<{ id: string; url: string } | null>(ctx, '/api/v1/captcha/active', null);
}

export function resolveIntervention(ctx: ApiCtx, req: ResolveInterventionRequest): Promise<Response> {
  return apiFetch(ctx, '/api/v1/jobs/resume', { method: 'POST', body: req });
}

// ── Policy & tags ──────────────────────────────────────────────────────────────
export function getPolicy(ctx: ApiCtx): Promise<PolicyConfig | null> {
  return getJson<PolicyConfig | null>(ctx, '/api/v1/policy', null);
}

export function getTags(ctx: ApiCtx): Promise<string[]> {
  return getJson<string[]>(ctx, '/api/v1/tags', []);
}

// ── Agent fleet (managed harnesses) ─────────────────────────────────────────
export function getHarnesses(ctx: ApiCtx): Promise<HarnessRecord[]> {
  return getJson<{ harnesses: HarnessRecord[] }>(ctx, '/api/v1/fleet/harnesses', { harnesses: [] })
    .then((d) => (Array.isArray(d?.harnesses) ? d.harnesses : []));
}

export function registerHarness(ctx: ApiCtx, input: { name: string; kind?: string; endpoint?: string; capabilities?: string[] }): Promise<Response> {
  return apiFetch(ctx, '/api/v1/fleet/harnesses', { method: 'POST', body: input });
}

export function harnessHeartbeat(ctx: ApiCtx, id: string, missionId?: string): Promise<Response> {
  return apiFetch(ctx, `/api/v1/fleet/harnesses/${encodeURIComponent(id)}/heartbeat`, { method: 'POST', body: missionId ? { mission_id: missionId } : {} });
}

export function unregisterHarness(ctx: ApiCtx, id: string): Promise<Response> {
  return apiFetch(ctx, `/api/v1/fleet/harnesses/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function getSkills(ctx: ApiCtx): Promise<SkillRecord[]> {
  return getJson<{ skills: SkillRecord[] }>(ctx, '/api/v1/fleet/skills', { skills: [] })
    .then((d) => (Array.isArray(d?.skills) ? d.skills : []));
}

export function sendAgentFeedback(ctx: ApiCtx, input: { harness_id: string; mission_id?: string; rating: 'good' | 'bad'; comment?: string; learned_skill?: string }): Promise<Response> {
  return apiFetch(ctx, '/api/v1/fleet/feedback', { method: 'POST', body: input });
}
