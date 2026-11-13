// ── Global store (§3, §7.1) ─────────────────────────────────────────────────
// Dependency-free observable store + selector hook via useSyncExternalStore.
// Normalized fleet state keyed by missionId; every stream routes in here.

import { useRef, useSyncExternalStore } from 'react';
import { emitUnauthorized } from './api';
import type {
  Mission, TelemetryMetrics, TelemetrySample, BudgetPool, Schedule,
  Intervention, AlertEntry, CognitionEntry, TimelineEntry, SocketStatus,
  GatewayHealth, PolicyConfig, LaneType, Worker, Skill, MissionPurpose,
  WorkerStatus,
} from './types';

export interface AppState {
  connection: {
    cognition: SocketStatus;
    intervention: SocketStatus;
    gateway: GatewayHealth;
  };
  lane: LaneType;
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
  pendingSync: number;                             // offline mutations queued in the SW
  // ── Lane / worker / skill extensions (SUMMER lane) ─────────────────────────
  workers: Worker[];
  skills: Skill[];
  purposeNarration: Record<string, string>;        // missionId -> narrative text
}

const COGNITION_CAP = 500;
const TELEMETRY_CAP = 120;
const TIMELINE_CAP = 300;
const ALERT_CAP = 100;

function initialState(): AppState {
  return {
    connection: { cognition: 'closed', intervention: 'closed', gateway: 'down' },
    lane: 'WINTER',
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
    // ── Lane / worker / skill extensions (SUMMER lane) ─────────────────────────
    workers: [],
    skills: [],
    purposeNarration: {},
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
  // ── Lane / worker / skill mutators ───────────────────────────────────────
  setLane, setWorkers, setSkills, addWorker, updateWorkerStatus, setPurposeNarration,
};

// ── Mutators ────────────────────────────────────────────────────────────────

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
  storeApi.set({ cognition: { ...state.cognition, [key]: next } });
  if (state.missions[key]) patchMission(key, { lastCognition: entry.intent });
}

function appendTimeline(entry: TimelineEntry) {
  const list = state.timeline[entry.missionId] ?? [];
  const next = [...list, entry].slice(-TIMELINE_CAP);
  storeApi.set({ timeline: { ...state.timeline, [entry.missionId]: next } });
}

function pushTelemetry(m: TelemetryMetrics) {
  const ramPct = m.ramTotal > 0 ? Math.round((m.ramUsed / m.ramTotal) * 100) : 0;
  const sample: TelemetrySample = { t: Date.now(), cpu: m.cpu, ramPct, tokens: m.inputTokens + m.outputTokens };
  const history = [...state.telemetryHistory, sample].slice(-TELEMETRY_CAP);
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

// ── Lane / worker / skill mutators (SUMMER lane) ───────────────────────────

function setLane(lane: LaneType) {
  storeApi.set({ lane });
}

function setWorkers(workers: Worker[]) {
  storeApi.set({ workers });
}

function setSkills(skills: Skill[]) {
  storeApi.set({ skills });
}

function addWorker(worker: Worker) {
  storeApi.set({ workers: [...state.workers, worker] });
}

function updateWorkerStatus(workerId: string, status: WorkerStatus) {
  storeApi.set({
    workers: state.workers.map((w) => (w.id === workerId ? { ...w, status } : w)),
  });
}

function setPurposeNarration(missionId: string, text: string) {
  storeApi.set({
    purposeNarration: { ...state.purposeNarration, [missionId]: text },
  });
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

const shallowArrayEqual = <T,>(a: T[], b: T[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export {
  storeApi, useStore,
};

