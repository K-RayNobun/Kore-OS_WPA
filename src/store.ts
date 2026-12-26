// ── Global store (§3, §7.1) ─────────────────────────────────────────────────
// Dependency-free observable store + selector hook via useSyncExternalStore.
// Normalized fleet state keyed by missionId; every stream routes in here.

import { useRef, useSyncExternalStore } from 'react';
import { emitUnauthorized } from './events';
import type {
  Mission, TelemetryMetrics, TelemetrySample, BudgetPool, Schedule,
  Intervention, AlertEntry, CognitionEntry, TimelineEntry, SocketStatus,
  GatewayHealth, PolicyConfig, HarnessRecord, SkillRecord,
} from './types';

export interface AppState {
  connection: {
    cognition: SocketStatus;
    intervention: SocketStatus;
    gateway: GatewayHealth;
  };
  missions: Record<string, Mission>;
  cognition: Record<string, CognitionEntry[]>;   // by missionId ('global' fallback)
  timeline: Record<string, TimelineEntry[]>;      // by missionId
  telemetry: TelemetryMetrics | null;
  telemetryHistory: TelemetrySample[];
  budget: BudgetPool | null;
  schedules: Schedule[];
  interventions: Intervention[];                  // queue (§4.6)
  alerts: AlertEntry[];
  policy: PolicyConfig | null;
  tags: string[];
  fleetOrder: string[];                            // ordered mission ids for keyboard nav
  focusedMissionId: string | null;
  pendingSync: number;                             // writes parked by the API client while offline
  harnesses: HarnessRecord[];                     // managed agent fleet (Agents tab)
  skills: SkillRecord[];                           // skill library granted to agents
}

const COGNITION_CAP = 500;
const TELEMETRY_CAP = 120;
const TIMELINE_CAP = 300;
const ALERT_CAP = 100;

function initialState(): AppState {
  return {
    connection: { cognition: 'closed', intervention: 'closed', gateway: 'down' },
    missions: {},
    cognition: {},
    timeline: {},
    telemetry: null,
    telemetryHistory: [],
    budget: null,
    schedules: [],
    interventions: [],
    alerts: [],
    policy: null,
    tags: [],
    fleetOrder: [],
    focusedMissionId: null,
    pendingSync: 0,
    harnesses: [],
    skills: [],
  };
}

let state: AppState = initialState();
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

const storeApi = {
  getState: () => state,
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  set(patch: Partial<AppState>) {
    state = { ...state, ...patch };
    emit();
  },
  reset() {
    state = initialState();
    emit();
  },
  onUnauthorized: emitUnauthorized,
  setConnection, upsertMissions, patchMission, appendCognition, appendTimeline,
  pushTelemetry, setBudget, setSchedules, setPolicy, setTags,
  enqueueIntervention, dequeueIntervention, pushAlert, markAlertsRead,
  setFleetOrder, setFocusedMission, setPendingSync,
  setHarnesses, setSkills,
};

// ── Mutators ────────────────────────────────────────────────────────────────

function setHarnesses(harnesses: HarnessRecord[]) {
  storeApi.set({ harnesses });
}

function setSkills(skills: SkillRecord[]) {
  storeApi.set({ skills });
}

function setConnection(patch: Partial<AppState['connection']>) {
  storeApi.set({ connection: { ...state.connection, ...patch } });
}

function upsertMissions(missions: Mission[]) {
  const next = { ...state.missions };
  for (const m of missions) next[m.missionId] = { ...next[m.missionId], ...m };
  storeApi.set({ missions: next });
}

function patchMission(missionId: string, patch: Partial<Mission>) {
  const existing = state.missions[missionId];
  const merged: Mission = existing
    ? { ...existing, ...patch }
    : ({ missionId, prompt: '', status: 'QUEUED', priority: 0, attributes: patch.attributes ?? ({} as Mission['attributes']), ...patch } as Mission);
  storeApi.set({ missions: { ...state.missions, [missionId]: merged } });
}

function appendCognition(missionId: string, entry: CognitionEntry) {
  const key = missionId || 'global';
  const list = state.cognition[key] ?? [];
  const next = [...list, entry].slice(-COGNITION_CAP);
  const mission = state.missions[key];
  // One store update: appending and marking the mission used to notify subscribers twice.
  storeApi.set({
    cognition: { ...state.cognition, [key]: next },
    ...(mission ? { missions: { ...state.missions, [key]: { ...mission, lastCognition: entry.intent } } } : {}),
  });
}

function appendTimeline(entry: TimelineEntry) {
  const list = state.timeline[entry.missionId] ?? [];
  const next = [...list, entry].slice(-TIMELINE_CAP);
  storeApi.set({ timeline: { ...state.timeline, [entry.missionId]: next } });
}

function pushTelemetry(m: TelemetryMetrics) {
  const ramPct = m.ramTotal > 0 ? Math.round((m.ramUsed / m.ramTotal) * 100) : 0;
  const previous = state.telemetryHistory[state.telemetryHistory.length - 1];
  // Heartbeats arrive about once a second: keep one sample per 3 s window so the
  // charts keep the same time scale as the REST poll they replace between ticks.
  const lastT = previous ? previous.t : 0;
  const history = Date.now() - lastT < 3000 && previous
    ? [...state.telemetryHistory.slice(0, -1), { ...previous, cpu: m.cpu, ramPct, tokens: m.inputTokens + m.outputTokens }]
    : [...state.telemetryHistory, { t: Date.now(), cpu: m.cpu, ramPct, tokens: m.inputTokens + m.outputTokens }].slice(-TELEMETRY_CAP);
  storeApi.set({ telemetry: m, telemetryHistory: history, connection: { ...state.connection, gateway: 'ok' } });
}

function setBudget(b: BudgetPool | null) {
  storeApi.set({ budget: b });
}

function setSchedules(s: Schedule[]) {
  storeApi.set({ schedules: s });
}

function setPolicy(p: PolicyConfig | null) {
  if (p) storeApi.set({ policy: p });
}

function setTags(t: string[]) {
  if (t.length) storeApi.set({ tags: t });
}

function enqueueIntervention(iv: Intervention) {
  if (state.interventions.some((x) => x.key === iv.key)) return;
  storeApi.set({ interventions: [...state.interventions, iv] });
}

function dequeueIntervention(key: string) {
  storeApi.set({ interventions: state.interventions.filter((x) => x.key !== key) });
}

function pushAlert(a: AlertEntry) {
  storeApi.set({ alerts: [a, ...state.alerts].slice(0, ALERT_CAP) });
}

function markAlertsRead() {
  storeApi.set({ alerts: state.alerts.map((a) => ({ ...a, read: true })) });
}

function setFleetOrder(ids: string[]) {
  storeApi.set({ fleetOrder: ids });
}

function setFocusedMission(id: string | null) {
  if (state.focusedMissionId === id) return;
  storeApi.set({ focusedMissionId: id });
}

function setPendingSync(n: number) {
  if (state.pendingSync === n) return;
  storeApi.set({ pendingSync: n });
}

// ── Selector hook ─────────────────────────────────────────────────────────────

function useStore<T>(selector: (s: AppState) => T, isEqual: (a: T, b: T) => boolean = Object.is): T {
  const last = useRef<{ v: T } | null>(null);
  const getSnapshot = () => {
    const next = selector(storeApi.getState());
    if (last.current && isEqual(last.current.v, next)) return last.current.v;
    last.current = { v: next };
    return next;
  };
  return useSyncExternalStore(storeApi.subscribe, getSnapshot, getSnapshot);
}

export {
  storeApi, useStore,
};

