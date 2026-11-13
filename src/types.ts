// ── Kore OS Control Center — domain model ───────────────────────────────────
// Central types for the multi-mission fleet, mission taxonomy, budget pool,
// scheduler, and real-time streams. See FRONTEND_SELF_REFLECTION_PLAN.md §11.

// ── Telemetry ───────────────────────────────────────────────────────────────
export interface TelemetryMetrics {
  cpu: number;
  ramUsed: number;
  ramTotal: number;
  inputTokens: number;
  outputTokens: number;
  burnRate: number;
  ceilActive: boolean;
}

export interface TelemetrySample {
  t: number; // epoch ms
  cpu: number;
  ramPct: number;
  tokens: number;
}

// ── Mission taxonomy (§11) ──────────────────────────────────────────────────
export type PresetName = 'urgent' | 'important' | 'free-time' | 'periodic' | 'long' | 'standard';
export type DurationClass = 'quick' | 'normal' | 'long';
export type RecurrenceKind = 'none' | 'interval' | 'cron';
export type AlertPolicy = 'silent' | 'in-app' | 'push';
export type Quadrant = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export interface Recurrence {
  kind: RecurrenceKind;
  intervalMinutes?: number;
  cron?: string;
  nextAt?: string;
}

/** Operator-declared characteristics of a mission. Orthogonal primitives. */
export interface MissionAttributes {
  urgency: number;      // 0–4
  importance: number;   // 0–4
  durationClass: DurationClass;
  estimateMinutes?: number;
  recurrence: Recurrence;
  tags: string[];
  category?: PresetName;
  deadline?: string;
  earliestStart?: string;
  quietHours?: { start: string; end: string }; // "HH:mm"
  budgetCap?: number;
  alertPolicy?: AlertPolicy;   // override; otherwise derived
  preemptible?: boolean;       // override; otherwise derived
}

// ── Missions & fleet ────────────────────────────────────────────────────────
export type MissionStatus =
  | 'QUEUED' | 'RUNNING' | 'PAUSED' | 'AWAITING_HUMAN'
  | 'INTERRUPTED' | 'COMPLETED' | 'FAILED' | 'CHECKPOINTING';

export interface Mission {
  missionId: string;
  prompt: string;
  status: MissionStatus;
  priority: number;
  attributes: MissionAttributes;
  budgetAllocated?: number;
  budgetConsumed?: number;
  tasksTotal?: number;
  tasksDone?: number;
  preemptedBy?: string | null;
  lastCognition?: string;
  queuedAt?: string;
  startedAt?: string;
  completedAt?: string;
  latestCheckpointIteration?: number;
}

export interface MissionStartRequest {
  prompt: string;
  missionId?: string;
  attributes: MissionAttributes;
  resumeFrom?: string; // checkpoint iteration/token to resume a long mission from
}

export interface MissionStartResponse {
  status: 'queued' | 'error';
  mission_id?: string;
  message?: string;
}

// ── Budget pool (§4.3) ──────────────────────────────────────────────────────
export interface BudgetPool {
  totalTokens: number;
  consumedTokens: number;
  reserveTokens: number;      // fenced-off minimum
  allocations: { missionId: string; allocated: number; consumed: number }[];
  burnRatePerMin?: number;
  ceilActive?: boolean;       // legacy global emergency brake
}

// ── Scheduler (§4.5 / §11) ──────────────────────────────────────────────────
export interface Schedule {
  id: string;
  name: string;
  prompt?: string;
  cronExpr?: string;
  intervalMinutes?: number;
  nextTriggerAt?: string;
  enabled: boolean;
  priorityOverride?: number;
  budgetAllocatedTokens?: number;
  maxConcurrentRuns?: number;
  lastStatus?: 'SUCCESS' | 'FAILED' | 'SKIPPED' | string;
  lastRunAt?: string;
  attributes?: Partial<MissionAttributes>;
}

// ── Artifacts ───────────────────────────────────────────────────────────────
export interface ArtifactRecord {
  id: string;
  missionId: string;
  taskId?: number;
  filename: string;
  filePath?: string;
  fileSize: number;
  mimeType: string;
  downloadUrl?: string;
  createdAt?: string;
}

// ── Audit / monitoring ──────────────────────────────────────────────────────
export interface DecisionRecord {
  id: string;
  thought: string;
  action?: string;
  execution_logs?: string;
}

export interface ProcessRecord {
  name: string;
  status: 'RUNNING' | 'STOPPED' | string;
}

export interface CheckpointRecord {
  id: string | number;
  missionId: string;
  loopIteration?: number;
  createdAt?: string;
  interruptionReason?: string | null;
}

export interface InterruptionRecord {
  id: string | number;
  missionId?: string;
  tool?: string;
  reason?: string;
  cleanupOk?: boolean;
  createdAt?: string;
}

export type TimelineKind =
  | 'state_change' | 'checkpoint' | 'tool' | 'interruption'
  | 'budget' | 'artifact' | 'cognition' | 'alert';

export interface TimelineEntry {
  id: string;
  missionId: string;
  kind: TimelineKind;
  label: string;
  detail?: string;
  t: number;
}

// ── Cognition ───────────────────────────────────────────────────────────────
export interface CognitionEntry {
  intent: string;
  rationale: string;
  t: number;
}

// ── Interventions (queue) ───────────────────────────────────────────────────
export type InterventionType = 'captcha' | 'clarification' | 'awaiting_human' | 'unknown';

export interface Intervention {
  key: string;             // dedupe key (missionId+taskId)
  type: InterventionType;
  missionId?: string;
  taskId?: string;
  url?: string;
  question?: string;
  choices?: string[];
  createdAt: number;
}

export interface ResolveInterventionRequest {
  sessionId: string;
  approved?: boolean;
  choice?: string;
  answer?: string;
}

// ── Alerts (notification center) ────────────────────────────────────────────
export type AlertSeverity = 'info' | 'warning' | 'critical';
export interface AlertEntry {
  id: string;
  severity: AlertSeverity;
  message: string;
  missionId?: string;
  t: number;
  read?: boolean;
}

// ── Policy config (published weights, §11.7/11.8) ───────────────────────────
export interface PolicyConfig {
  weightUrgency: number;
  weightImportance: number;
  categoryBias: Partial<Record<PresetName, number>>;
  reservePct: number; // budget reserve fraction
}

// ── Connection health ───────────────────────────────────────────────────────
export type SocketStatus = 'connecting' | 'live' | 'reconnecting' | 'closed';
export type GatewayHealth = 'ok' | 'stale' | 'down';

// ── WS frame envelope (§4.2 session multiplexing) ───────────────────────────
export interface IpcFrameEnvelope {
  session_id?: string;
  type: string;
  payload?: Record<string, unknown>;
  timestamp?: string;
}

// ── Navigation ──────────────────────────────────────────────────────────────
export type NavTab = 'fleet' | 'monitor' | 'schedules' | 'budget' | 'settings';

// ── Lanes (lane SUMMER = parallel work isolation, lane WINTER = single flow) ──
export type LaneType = 'WINTER' | 'SUMMER';

// ── Workers (sub-agents) ────────────────────────────────────────────────────
export type WorkerRole = 'admin' | 'supervisor' | 'worker' | 'cron' | 'researcher';
export type WorkerStatus = 'QUEUED' | 'RUNNING' | 'PAUSED' | 'BLOCKED' | 'IDLE' | 'COMPLETED' | 'FAILED';

export interface Worker {
  id: string;
  role: WorkerRole;
  status: WorkerStatus;
  lane: LaneType;
  skillIds: string[];
  missionId: string | null;
  purposeNarration: string | null;
}

export interface Skill {
  id: string;
  name: string;
  proficiency: number; // 0–100
  color: string;
}

export interface MissionPurpose {
  missionId: string;
  narrativeText: string;
  priority: number; // 0–4
}
