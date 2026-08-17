// ── Typed API client (§7.2) ─────────────────────────────────────────────────
// One function per gateway endpoint. Shared 401 handling + graceful degradation:
// endpoints the backend has not shipped yet resolve to null/[] instead of
// throwing, so the UI ships "dark" until the API exists (§9).

import type {
  TelemetryMetrics, Mission, MissionStartResponse, MissionAttributes,
  BudgetPool, Schedule, ArtifactRecord, DecisionRecord, ProcessRecord,
  CheckpointRecord, InterruptionRecord, PolicyConfig, ResolveInterventionRequest,
} from './types';
import { recordOk } from './sync';

const UNAUTH_EVENT = 'kore:unauthorized';

export function emitUnauthorized() {
  window.dispatchEvent(new Event(UNAUTH_EVENT));
}

export function onUnauthorized(handler: () => void): () => void {
  window.addEventListener(UNAUTH_EVENT, handler);
  return () => window.removeEventListener(UNAUTH_EVENT, handler);
}

export interface ApiCtx {
  baseUrl: string;
  token: string;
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
  const res = await fetch(`${ctx.baseUrl}${path}`, {
    method: opts.method || 'GET',
    headers,
    body,
    signal: opts.signal,
  });
  if (res.status === 401) {
    emitUnauthorized();
    throw new Error('Unauthorized');
  }
  return res;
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
    const res = await fetch(`${ctx.baseUrl}/api/v1/auth/verify`, {
      headers: { 'X-Kore-Core-Token': ctx.token },
    });
    return res.ok;
  } catch {
    return false;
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

export function artifactDownloadUrl(ctx: ApiCtx, a: ArtifactRecord): string {
  return a.downloadUrl || `${ctx.baseUrl}/api/v1/artifacts/download/${a.id}`;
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
