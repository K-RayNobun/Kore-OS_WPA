import { useState } from 'react';
import { CalendarClock, Plus, Trash2, Power, AlertTriangle } from 'lucide-react';
import type { ApiCtx } from '../api';
import { getSchedules, createSchedule, updateSchedule, deleteSchedule, ensureOk } from '../api';
import type { Schedule, RecurrenceKind, DurationClass } from '../types';
import { useStore, storeApi } from '../store';
import { relativeToIso } from '../format';
import { Surface, SectionTitle, EmptyState, Pill } from './ui';
import { cx } from './ui-lib';

// Module-level so the React compiler does not treat it as render code: the
// timestamp is only taken when a change actually fails, from a click handler.
function scheduleChangeFailed(err: unknown) {
  const now = Date.now();
  storeApi.pushAlert({ id: `schedule-${now}`, severity: 'warning', message: err instanceof Error ? err.message : 'Modification du planning refusée', t: now });
}

// Values written by the engine's scheduler after each due check.
function StatusPill({ s }: { s?: string }) {
  if (!s) return null;
  if (s === 'QUEUED') return <Pill tone="cyan">queued</Pill>;
  if (s === 'FAILED' || s === 'INVALID_SCHEDULE') return <Pill tone="red"><AlertTriangle size={9} />{s === 'FAILED' ? 'failed' : 'invalid'}</Pill>;
  if (s.startsWith('SKIPPED')) return <Pill tone="amber"><AlertTriangle size={9} />{s === 'SKIPPED_NO_PROMPT' ? 'no prompt' : 'no budget'}</Pill>;
  return <Pill tone="zinc">{s.toLowerCase()}</Pill>;
}

export function SchedulesPanel({ ctx }: { ctx: ApiCtx }) {
  const schedules = useStore((s) => s.schedules);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState<{ name: string; prompt: string; kind: RecurrenceKind; intervalMinutes: number; cron: string; duration: DurationClass; urgency: number; importance: number; tags: string }>({
    name: '', prompt: '', kind: 'interval', intervalMinutes: 1440, cron: '0 6 * * *', duration: 'normal', urgency: 2, importance: 2, tags: '',
  });

  const submit = async () => {
    if (!form.name.trim()) return;
    const attrs: Schedule['attributes'] = {
      urgency: form.urgency, importance: form.importance, durationClass: form.duration,
      tags: form.tags ? form.tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
      recurrence: form.kind === 'none' ? { kind: 'none' } : form.kind === 'cron' ? { kind: 'cron', cron: form.cron } : { kind: 'interval', intervalMinutes: form.intervalMinutes },
    };
    setSaving(true);
    try {
      // The list is reloaded only after the gateway has accepted the schedule; a refusal is shown.
      await ensureOk(await createSchedule(ctx, { name: form.name.trim(), prompt: form.prompt.trim(), cronExpr: form.kind === 'cron' ? form.cron : undefined, intervalMinutes: form.kind === 'interval' ? form.intervalMinutes : undefined, enabled: true, attributes: attrs }));
      storeApi.setSchedules(await getSchedules(ctx));
      setCreating(false);
      setError('');
      setForm({ name: '', prompt: '', kind: 'interval', intervalMinutes: 1440, cron: '0 6 * * *', duration: 'normal', urgency: 2, importance: 2, tags: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Planning non créé');
    }
    setSaving(false);
  };

  const change = async (run: () => Promise<Response>) => {
    try {
      await ensureOk(await run());
      storeApi.setSchedules(await getSchedules(ctx));
    } catch (err) {
      scheduleChangeFailed(err);
    }
  };

  return (
    <div className="p-3 space-y-3">
      <SectionTitle
        icon={CalendarClock}
        action={
          <button onClick={() => setCreating((v) => !v)} className="flex items-center gap-1 px-2 py-1 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-[10px] text-zinc-300">
            <Plus size={11} /> New
          </button>
        }
      >
        Recurring
      </SectionTitle>

      {creating && (
        <Surface className="p-3 space-y-2">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Schedule name" className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-[11px] text-zinc-200 focus:outline-none focus:border-zinc-700" />
          <input value={form.prompt} onChange={(e) => setForm({ ...form, prompt: e.target.value })} placeholder="Prompt to run" className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-[11px] text-zinc-200 focus:outline-none focus:border-zinc-700" />
          <div className="grid grid-cols-2 gap-2">
            <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as RecurrenceKind })} className="bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-[11px] text-zinc-200 focus:outline-none">
              <option value="interval">Interval</option>
              <option value="cron">Cron</option>
            </select>
            {form.kind === 'interval'
              ? <input type="number" value={form.intervalMinutes} onChange={(e) => setForm({ ...form, intervalMinutes: Number(e.target.value) })} placeholder="minutes" className="bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-[11px] font-mono text-zinc-200" />
              : <input value={form.cron} onChange={(e) => setForm({ ...form, cron: e.target.value })} placeholder="0 6 * * *" className="bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-[11px] font-mono text-zinc-200" />}
            <label className="flex items-center gap-1 text-[10px] text-zinc-500">Urg
              <input type="number" min={0} max={4} value={form.urgency} onChange={(e) => setForm({ ...form, urgency: Number(e.target.value) })} className="w-10 bg-zinc-900 border border-zinc-800 rounded px-1 py-1 text-[11px] font-mono text-zinc-200" />
            </label>
            <label className="flex items-center gap-1 text-[10px] text-zinc-500">Imp
              <input type="number" min={0} max={4} value={form.importance} onChange={(e) => setForm({ ...form, importance: Number(e.target.value) })} className="w-10 bg-zinc-900 border border-zinc-800 rounded px-1 py-1 text-[11px] font-mono text-zinc-200" />
            </label>
          </div>
          <select value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value as DurationClass })} className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-[11px] text-zinc-200 focus:outline-none">
            <option value="quick">Quick</option>
            <option value="normal">Normal</option>
            <option value="long">Long</option>
          </select>
          <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="tags (comma sep)" className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-[11px] text-zinc-200 focus:outline-none focus:border-zinc-700" />
          {error && <div role="alert" className="text-[10px] text-red-400 font-mono">{error}</div>}
          <button onClick={submit} disabled={saving} className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white py-2.5 rounded-lg text-[10px] font-bold uppercase">{saving ? 'Saving…' : 'Create schedule'}</button>
        </Surface>
      )}

      {schedules.length === 0 && !creating && (
        <EmptyState icon={CalendarClock} title="No recurring tasks yet." hint="Create a schedule to run prompts on an interval or cron." />
      )}

      {schedules.map((s) => (
        <Surface key={s.id} className="p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-xs text-zinc-200 font-medium truncate">{s.name}</div>
              <div className="text-[9px] text-zinc-500 font-mono truncate">{s.cronExpr || (s.intervalMinutes ? `every ${s.intervalMinutes}m` : 'one-shot')}</div>
            </div>
            <StatusPill s={s.lastStatus} />
            <button
              onClick={() => change(() => updateSchedule(ctx, s.id, { enabled: !s.enabled }))}
              className={cx('p-1.5 rounded-lg transition', s.enabled ? 'text-emerald-400 bg-emerald-950 hover:bg-emerald-900' : 'text-zinc-600 bg-zinc-900 hover:bg-zinc-800')}
              title={s.enabled ? 'Enabled' : 'Disabled'}
            >
              <Power size={13} />
            </button>
            <button onClick={() => change(() => deleteSchedule(ctx, s.id))} className="p-1.5 rounded-lg text-zinc-600 hover:text-red-400 hover:bg-red-950/40">
              <Trash2 size={13} />
            </button>
          </div>
          {s.attributes && (
            <div className="flex items-center gap-1 mt-1.5 text-[9px] text-zinc-500 font-mono flex-wrap">
              <span>u{s.attributes.urgency} i{s.attributes.importance}</span>
              <span>· {s.attributes.durationClass}</span>
              {(s.attributes.tags ?? []).map((t) => <span key={t} className="px-1 bg-zinc-800 rounded">#{t}</span>)}
              {s.nextTriggerAt && <span>· next {relativeToIso(s.nextTriggerAt)}</span>}
            </div>
          )}
        </Surface>
      ))}
    </div>
  );
}
