// ── Mission taxonomy policy (§11) ───────────────────────────────────────────
// Pure functions: presets, Eisenhower scoring, derived alert/preemption policy,
// plain-English summaries, and budget suggestion. The backend owns the canonical
// priority; this mirrors its published weights for a faithful preview (§11.8).

import type {
  MissionAttributes, PresetName, Quadrant, AlertPolicy, PolicyConfig,
} from './types';

export const DEFAULT_POLICY: PolicyConfig = {
  weightUrgency: 12,
  weightImportance: 10,
  categoryBias: {
    urgent: 8,
    important: 4,
    'free-time': -20,
    long: 0,
    periodic: 0,
    standard: 0,
  },
  reservePct: 0.1,
};

export const URGENCY_LABELS = ['none', 'low', 'medium', 'high', 'critical'];
export const IMPORTANCE_LABELS = ['trivial', 'minor', 'moderate', 'high', 'vital'];

export function emptyRecurrence() {
  return { kind: 'none' as const };
}

/** A neutral starting attribute set. */
export function defaultAttributes(): MissionAttributes {
  return {
    urgency: 2,
    importance: 2,
    durationClass: 'normal',
    recurrence: emptyRecurrence(),
    tags: [],
    category: 'standard',
  };
}

/** Preset bundles — the operator-named buckets (§11.2). */
export function applyPreset(base: MissionAttributes, preset: PresetName): MissionAttributes {
  const next: MissionAttributes = { ...base, category: preset };
  switch (preset) {
    case 'urgent':
      next.urgency = 4;
      next.importance = Math.max(base.importance, 2);
      next.alertPolicy = 'push';
      next.preemptible = false;
      break;
    case 'important':
      next.importance = 4;
      next.urgency = Math.min(base.urgency, 2);
      next.alertPolicy = 'in-app';
      next.preemptible = false;
      break;
    case 'free-time':
      next.urgency = 0;
      next.importance = Math.min(base.importance, 1);
      next.recurrence = emptyRecurrence();
      next.alertPolicy = 'silent';
      next.preemptible = true;
      break;
    case 'periodic':
      if (next.recurrence.kind === 'none') {
        next.recurrence = { kind: 'interval', intervalMinutes: 1440 }; // daily default
      }
      break;
    case 'long':
      next.durationClass = 'long';
      next.preemptible = true;
      if (!next.estimateMinutes) next.estimateMinutes = 120;
      break;
    case 'standard':
    default:
      break;
  }
  return next;
}

/** Eisenhower quadrant from urgency × importance (threshold at the midpoint). */
export function quadrant(urgency: number, importance: number): Quadrant {
  const u = urgency >= 3;
  const i = importance >= 3;
  if (u && i) return 'Q1';
  if (!u && i) return 'Q2';
  if (u && !i) return 'Q3';
  return 'Q4';
}

export const QUADRANT_META: Record<Quadrant, { label: string; hint: string; color: string }> = {
  Q1: { label: 'Do now', hint: 'urgent + important', color: 'text-red-400' },
  Q2: { label: 'Schedule', hint: 'important, not urgent', color: 'text-cyan-400' },
  Q3: { label: 'Quick lane', hint: 'urgent, not important', color: 'text-amber-400' },
  Q4: { label: 'Free-time', hint: 'neither — opportunistic', color: 'text-zinc-500' },
};

/** Derived canonical priority preview (mirrors backend, §11.3). */
export function computePriority(attrs: MissionAttributes, policy: PolicyConfig = DEFAULT_POLICY): number {
  const bias = (attrs.category && policy.categoryBias[attrs.category]) || 0;
  const raw = policy.weightUrgency * attrs.urgency + policy.weightImportance * attrs.importance + bias;
  return Math.round(raw);
}

/** Is this free-time (opportunistic) work? */
export function isFreeTime(attrs: MissionAttributes): boolean {
  return attrs.category === 'free-time' || (attrs.urgency <= 0 && attrs.importance <= 1);
}

export function derivedPreemptible(attrs: MissionAttributes): boolean {
  if (typeof attrs.preemptible === 'boolean') return attrs.preemptible;
  if (isFreeTime(attrs)) return true;
  return quadrant(attrs.urgency, attrs.importance) === 'Q3';
}

export function derivedAlertPolicy(attrs: MissionAttributes): AlertPolicy {
  if (attrs.alertPolicy) return attrs.alertPolicy;
  if (isFreeTime(attrs)) return 'silent';
  if (attrs.urgency >= 4) return 'push';
  return 'in-app';
}

/** Budget suggestion in tokens from duration + importance (§11.5). */
export function suggestBudget(attrs: MissionAttributes): number {
  const base =
    attrs.durationClass === 'long' ? 80000 :
    attrs.durationClass === 'quick' ? 15000 : 40000;
  const importanceMult = 1 + attrs.importance * 0.15;
  return Math.round(base * importanceMult);
}

export function recurrenceLabel(attrs: MissionAttributes): string | null {
  const r = attrs.recurrence;
  if (r.kind === 'none') return null;
  if (r.kind === 'cron') return `cron ${r.cron || ''}`.trim();
  const m = r.intervalMinutes || 0;
  if (m % 1440 === 0) return m === 1440 ? 'daily' : `every ${m / 1440}d`;
  if (m % 60 === 0) return `every ${m / 60}h`;
  return `every ${m}m`;
}

/** Plain-English policy summary chips (§11.5). */
export function policySummary(attrs: MissionAttributes): string[] {
  const q = quadrant(attrs.urgency, attrs.importance);
  const chips: string[] = [];
  if (isFreeTime(attrs)) chips.push('free-time · opportunistic');
  else chips.push(QUADRANT_META[q].label.toLowerCase());
  chips.push(attrs.durationClass);
  const rec = recurrenceLabel(attrs);
  chips.push(rec ? rec : 'one-shot');
  chips.push(derivedPreemptible(attrs) ? 'preemptible' : 'protected');
  chips.push(`${derivedAlertPolicy(attrs)} alerts`);
  if (attrs.deadline) chips.push('has deadline');
  return chips;
}
