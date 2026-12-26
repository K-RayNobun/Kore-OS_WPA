// ── WebSocket manager (§3, §4.2, §7.1/7.3) ──────────────────────────────────
// Owns both sockets (cognition + intervention), reconnects with backoff, routes
// every frame into the store keyed by session_id, and fires onReconnect so REST
// state can be re-hydrated (the sockets have no replay).

import { emitUnauthorized, fetchWsTicket, verifyToken } from './api';
import { storeApi } from './store';
import type { AlertSeverity, Intervention, InterventionType, Mission, TelemetryMetrics } from './types';

interface ManagedSocket {
  ws: WebSocket | null;
  retries: number;
  timer: ReturnType<typeof setTimeout> | null;
}

export class WsManager {
  private restBaseUrl: string;
  private baseUrl: string;
  private token: string;
  private onReconnect: () => void;
  private verifyingToken = false;
  private mounted = true;
  private cog: ManagedSocket = { ws: null, retries: 0, timer: null };
  private iv: ManagedSocket = { ws: null, retries: 0, timer: null };

  constructor(baseUrl: string, token: string, onReconnect: () => void) {
    this.restBaseUrl = baseUrl;
    this.baseUrl = baseUrl.replace(/^http/, 'ws');
    this.token = token;
    this.onReconnect = onReconnect;
  }

  start() {
    this.connectCognition();
    this.connectIntervention();
  }

  stop() {
    this.mounted = false;
    for (const s of [this.cog, this.iv]) {
      if (s.timer) clearTimeout(s.timer);
      if (s.ws) s.ws.close();
    }
  }

  private backoff(s: ManagedSocket, reconnect: () => void) {
    if (!this.mounted) return;
    const delay = Math.min(1000 * 2 ** s.retries, 30000) + Math.random() * 1000;
    s.retries++;
    s.timer = setTimeout(reconnect, delay);
  }

  /** Ticket for the next handshake, or null when it could not be obtained. */
  private async wsUrl(path: string): Promise<string | null> {
    const ticket = await fetchWsTicket({ baseUrl: this.restBaseUrl, token: this.token });
    if (!ticket) return null;
    return `${this.baseUrl}${path}?ws_ticket=${encodeURIComponent(ticket)}`;
  }

  private connectCognition() {
    if (!this.mounted) return;
    storeApi.setConnection({ cognition: this.cog.retries === 0 ? 'connecting' : 'reconnecting' });
    void this.wsUrl('/api/v1/stream/cognition').then((url) => {
      if (!this.mounted || !url) {
        // No ticket: the gateway is unreachable or the token was refused.
        if (!url) this.backoff(this.cog, () => this.connectCognition());
        return;
      }
      this.openCognition(url);
    });
  }

  private openCognition(url: string) {
    const ws = new WebSocket(url);
    this.cog.ws = ws;
    let opened = false;

    ws.onopen = () => {
      opened = true;
      this.cog.retries = 0;
      storeApi.setConnection({ cognition: 'live' });
    };
    ws.onmessage = (e) => this.handleCognition(e.data);
    ws.onerror = () => storeApi.setConnection({ cognition: 'reconnecting' });
    ws.onclose = async () => {
      // A close before any open is the gateway refusing the handshake: a wrong
      // token would otherwise look like an endless "reconnecting" state.
      if (!opened && this.cog.retries === 0 && !(await this.tokenStillValid())) return;
      if (!this.mounted) return;
      storeApi.setConnection({ cognition: 'reconnecting' });
      this.backoff(this.cog, () => this.connectCognition());
    };
  }

  /** Rejected sockets do not expose the HTTP status, so the token is checked over REST. */
  private async tokenStillValid(): Promise<boolean> {
    if (this.verifyingToken) return true;
    this.verifyingToken = true;
    const valid = await verifyToken({ baseUrl: this.restBaseUrl, token: this.token });
    this.verifyingToken = false;
    if (!valid) {
      this.stop();
      emitUnauthorized();
    }
    return valid;
  }

  private connectIntervention() {
    if (!this.mounted) return;
    storeApi.setConnection({ intervention: this.iv.retries === 0 ? 'connecting' : 'reconnecting' });
    void this.wsUrl('/api/v1/stream/intervention').then((url) => {
      if (!this.mounted || !url) {
        if (!url) this.backoff(this.iv, () => this.connectIntervention());
        return;
      }
      this.openIntervention(url);
    });
  }

  private openIntervention(url: string) {
    const ws = new WebSocket(url);
    this.iv.ws = ws;
    let opened = false;

    ws.onopen = () => {
      opened = true;
      const wasDown = this.iv.retries > 0;
      this.iv.retries = 0;
      storeApi.setConnection({ intervention: 'live' });
      if (wasDown) this.onReconnect(); // catch-up (§7.3)
    };
    ws.onmessage = (e) => this.handleIntervention(e.data);
    ws.onerror = () => storeApi.setConnection({ intervention: 'reconnecting' });
    ws.onclose = async () => {
      if (!opened && this.iv.retries === 0 && !(await this.tokenStillValid())) return;
      if (!this.mounted) return;
      storeApi.setConnection({ intervention: 'reconnecting' });
      this.backoff(this.iv, () => this.connectIntervention());
    };
  }

  private handleCognition(raw: string) {
    try {
      const data = JSON.parse(raw) as { session_id?: string; intent?: string; rationale?: string };
      const missionId = data.session_id || 'global';
      storeApi.appendCognition(missionId, {
        intent: data.intent ?? '',
        rationale: data.rationale ?? '',
        t: Date.now(),
      });
    } catch { /* ignore malformed */ }
  }

  private handleIntervention(raw: string) {
    let frame: { session_id?: string; type?: string; payload?: Record<string, unknown> };
    try { frame = JSON.parse(raw); } catch { return; }
    const p = frame.payload ?? {};
    const missionId = frame.session_id || (p.mission_id as string) || undefined;
    const now = Date.now();

    switch (frame.type) {
      case 'fleet_update': {
        // Fleet snapshot from the 24/7 supervisor: agents + skill library.
        const hs = p.harnesses as import('./types').HarnessRecord[] | undefined;
        const sk = p.skills as import('./types').SkillRecord[] | undefined;
        if (Array.isArray(hs)) storeApi.setHarnesses(hs);
        if (Array.isArray(sk)) storeApi.setSkills(sk);
        break;
      }
      case 'harness_event': {
        // Live lifecycle event (offline, dead, assigned…): surface as an alert.
        const name = p.harness_name ? String(p.harness_name) : String(p.harness_id ?? 'agent');
        const evt = String(p.event ?? 'update');
        const detail = p.detail ? ` — ${String(p.detail)}` : '';
        const tone = evt === 'offline' || evt === 'dead' ? 'warning' : 'info';
        this.alert(tone, `Agent ${name} : ${evt}${detail}`);
        break;
      }
      case 'state_change': {
        const st = p.state as Mission['status'];
        if (missionId) {
          storeApi.patchMission(missionId, { status: st });
          storeApi.appendTimeline({ id: `${missionId}-${now}`, missionId, kind: 'state_change', label: `→ ${st}`, t: now });
        }
        if (st === 'AWAITING_HUMAN' && missionId) {
          storeApi.enqueueIntervention({
            key: `${missionId}-${p.task_id ?? 'x'}`,
            type: 'awaiting_human',
            missionId,
            taskId: p.task_id != null ? String(p.task_id) : undefined,
            createdAt: now,
          });
          this.alert('warning', `Mission ${missionId} awaits human input`, missionId);
        }
        break;
      }
      case 'intervention_request': {
        const type = (p.intervention_type as InterventionType) || 'unknown';
        const iv: Intervention = {
          key: `${missionId ?? 'm'}-${p.task_id ?? 'x'}`,
          type,
          missionId,
          taskId: p.task_id != null ? String(p.task_id) : undefined,
          url: p.url as string | undefined,
          question: p.question as string | undefined,
          choices: p.choices as string[] | undefined,
          createdAt: now,
        };
        storeApi.enqueueIntervention(iv);
        this.alert('critical', `${type} needed${missionId ? ` · ${missionId}` : ''}`, missionId);
        break;
      }
      case 'artifact_manifest': {
        // The engine announces one artifact per frame (id, mission_id, file_name, …).
        const id = typeof p.id === 'string' ? p.id : null;
        const owner = typeof p.mission_id === 'string' ? p.mission_id : missionId;
        if (id && owner) {
          storeApi.appendTimeline({ id: `${owner}-art-${id}`, missionId: owner, kind: 'artifact', label: `artifact: ${typeof p.file_name === 'string' ? p.file_name : id}`, t: now });
        }
        break;
      }
      case 'mission_update': {
        if (p.missions) storeApi.upsertMissions(p.missions as Mission[]);
        else if (missionId) storeApi.patchMission(missionId, p as Partial<Mission>);
        break;
      }
      case 'budget_update': {
        if (p.pool) storeApi.setBudget(p.pool as import('./types').BudgetPool);
        break;
      }
      case 'checkpoint': {
        if (missionId) storeApi.appendTimeline({ id: `${missionId}-cp-${now}`, missionId, kind: 'checkpoint', label: `checkpoint @ iter ${p.loop_iteration ?? '?'}`, t: now });
        break;
      }
      case 'interruption': {
        if (missionId) {
          storeApi.appendTimeline({ id: `${missionId}-int-${now}`, missionId, kind: 'interruption', label: `interrupted: ${p.reason ?? 'unknown'}`, detail: p.tool as string, t: now });
          this.alert('warning', `Mission ${missionId} interrupted`, missionId);
        }
        break;
      }
      case 'tool_execution': {
        // Contract fields: action (tool name) and status.
        if (missionId) {
          storeApi.appendTimeline({ id: `${missionId}-tool-${now}`, missionId, kind: 'tool', label: `tool: ${typeof p.action === 'string' ? p.action : '?'}`, detail: typeof p.status === 'string' ? p.status : undefined, t: now });
        }
        break;
      }
      case 'alert': {
        this.alert((p.severity as AlertSeverity) || 'info', String(p.message ?? 'alert'), missionId);
        break;
      }
      case 'telemetry_heartbeat': {
        // The engine heartbeat carries cpu, ram (bytes used), the cumulative token
        // counter and burnRate. It carries no RAM total and no input/output split,
        // so it refreshes those fields of the last REST sample instead of replacing it.
        const prev = storeApi.getState().telemetry;
        const metrics: TelemetryMetrics = prev
          ? {
              ...prev,
              cpu: typeof p.cpu === 'number' ? p.cpu : prev.cpu,
              ramUsed: typeof p.ram === 'number' ? p.ram : prev.ramUsed,
              burnRate: typeof p.burnRate === 'number' ? p.burnRate : prev.burnRate,
            }
          : {
              cpu: Number(p.cpu ?? 0),
              ramUsed: Number(p.ram ?? 0),
              ramTotal: 0,
              inputTokens: 0,
              outputTokens: 0,
              burnRate: Number(p.burnRate ?? 0),
              ceilActive: false,
            };
        storeApi.pushTelemetry(metrics);
        break;
      }
      default:
        break;
    }
  }

  private alert(severity: AlertSeverity, message: string, missionId?: string) {
    storeApi.pushAlert({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, severity, message, missionId, t: Date.now() });
  }
}
