import { useMemo, useState } from 'react';
import { Send, ChevronDown, ChevronUp, X } from 'lucide-react';
import { startMission, getTags } from '../api';
import type { ApiCtx } from '../api';
import type { MissionAttributes, PresetName, DurationClass, RecurrenceKind } from '../types';
import {
  defaultAttributes, applyPreset, quadrant, QUADRANT_META, computePriority,
  suggestBudget, policySummary, URGENCY_LABELS, IMPORTANCE_LABELS,
} from '../policy';
import { useStore } from '../store';

const PRESETS: { key: PresetName; label: string }[] = [
  { key: 'urgent', label: 'Urgent' },
  { key: 'important', label: 'Important' },
  { key: 'free-time', label: 'Free-time' },
  { key: 'periodic', label: 'Periodic' },
  { key: 'long', label: 'Long' },
];

function Stepper({ label, value, labels, onChange }: { label: string; value: number; labels: string[]; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
        <span className="uppercase tracking-wider">{label}</span>
        <span className="font-mono text-zinc-200">{labels[value] ?? value}</span>
      </div>
      <div className="flex gap-1">
        {[0, 1, 2, 3, 4].map((n) => (
          <button
            key={n}
            onClick={() => onChange(n)}
            className={`flex-1 h-6 rounded text-[10px] font-mono transition ${
              n <= value ? 'bg-emerald-600/70 text-white' : 'bg-zinc-800 text-zinc-500'
            }`}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

export function LaunchSheet({ ctx, onLaunched, onClose, embedded }: { ctx: ApiCtx; onLaunched?: (id: string) => void; onClose?: () => void; embedded?: boolean }) {
  const [prompt, setPrompt] = useState('');
  const [attrs, setAttrs] = useState<MissionAttributes>(defaultAttributes());
  const [advanced, setAdvanced] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [resumeFrom, setResumeFrom] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const policy = useStore((s) => s.policy);
  const knownTags = useStore((s) => s.tags);

  const q = quadrant(attrs.urgency, attrs.importance);
  const priority = useMemo(() => computePriority(attrs, policy ?? undefined), [attrs, policy]);
  const budget = useMemo(() => attrs.budgetCap ?? suggestBudget(attrs), [attrs]);
  const summary = useMemo(() => policySummary(attrs), [attrs]);

  const patch = (p: Partial<MissionAttributes>) => setAttrs((a) => ({ ...a, ...p }));
  const preset = (key: PresetName) => setAttrs((a) => applyPreset(a, key));

  const addTag = (t: string) => {
    const tag = t.trim().toLowerCase();
    if (tag && !attrs.tags.includes(tag)) patch({ tags: [...attrs.tags, tag] });
    setTagInput('');
  };

  const launch = async () => {
    if (!prompt.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await startMission(ctx, prompt.trim(), { ...attrs, budgetCap: budget }, undefined, resumeFrom.trim() || undefined);
      if ((res.status === 'queued' || res.status === 'resuming') && res.mission_id) {
        setPrompt('');
        setAttrs(defaultAttributes());
        setResumeFrom('');
        getTags(ctx).then((t) => t); // refresh tags opportunistically
        onLaunched?.(res.mission_id);
      } else {
        setError(res.message || 'Failed to start mission');
      }
    } catch (err) {
      // The gateway's own refusal (invalid prompt, engine unavailable…) is more useful than a generic message.
      setError(err instanceof Error ? err.message : 'Cannot reach gateway');
    }
    setLoading(false);
  };

  return (
    <div className={embedded ? 'p-3 space-y-3' : 'bg-zinc-950 border border-zinc-900 rounded-lg p-3 space-y-3'}>
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">New Mission</span>
        {onClose && <button onClick={onClose} className="text-zinc-600 hover:text-white"><X size={14} /></button>}
      </div>

      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="Mission objective…"
        rows={2}
        className="w-full bg-zinc-900 border border-zinc-800 rounded p-2 text-xs font-mono text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-700 resize-none"
      />

      {/* Preset chips */}
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            onClick={() => preset(p.key)}
            className={`px-2.5 py-1 rounded-full text-[10px] font-semibold transition border ${
              attrs.category === p.key
                ? 'bg-emerald-600/20 border-emerald-600 text-emerald-300'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-zinc-700'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Urgency / importance + Eisenhower preview */}
      <div className="grid grid-cols-[1fr_auto] gap-3 items-center">
        <div className="space-y-2">
          <Stepper label="Urgency" value={attrs.urgency} labels={URGENCY_LABELS} onChange={(v) => patch({ urgency: v })} />
          <Stepper label="Importance" value={attrs.importance} labels={IMPORTANCE_LABELS} onChange={(v) => patch({ importance: v })} />
        </div>
        <div className="w-20">
          <div className="grid grid-cols-2 grid-rows-2 gap-0.5 aspect-square">
            {(['Q2', 'Q1', 'Q4', 'Q3'] as const).map((quad) => (
              <div
                key={quad}
                className={`rounded-sm flex items-center justify-center text-[8px] font-bold ${
                  q === quad ? 'bg-emerald-600 text-white' : 'bg-zinc-900 text-zinc-700'
                }`}
              >
                {quad}
              </div>
            ))}
          </div>
          <div className={`text-[9px] text-center mt-1 font-semibold ${QUADRANT_META[q].color}`}>{QUADRANT_META[q].label}</div>
        </div>
      </div>

      {/* Recurrence + duration */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <div className="text-[10px] text-zinc-400 uppercase tracking-wider mb-1">Repeat</div>
          <select
            value={attrs.recurrence.kind}
            onChange={(e) => {
              const kind = e.target.value as RecurrenceKind;
              if (kind === 'none') patch({ recurrence: { kind } });
              else if (kind === 'cron') patch({ recurrence: { kind: 'cron', cron: '0 6 * * *' } });
              else patch({ recurrence: { kind: 'interval', intervalMinutes: 1440 } });
            }}
            className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1.5 text-[11px] text-zinc-200 focus:outline-none"
          >
            <option value="none">One-shot</option>
            <option value="interval">Interval</option>
            <option value="cron">Cron</option>
          </select>
        </div>
        <div>
          <div className="text-[10px] text-zinc-400 uppercase tracking-wider mb-1">Duration</div>
          <select
            value={attrs.durationClass}
            onChange={(e) => patch({ durationClass: e.target.value as DurationClass })}
            className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1.5 text-[11px] text-zinc-200 focus:outline-none"
          >
            <option value="quick">Quick</option>
            <option value="normal">Normal</option>
            <option value="long">Long</option>
          </select>
        </div>
      </div>

      {attrs.recurrence.kind === 'interval' && (
        <input
          type="number"
          min={1}
          value={attrs.recurrence.intervalMinutes ?? 1440}
          onChange={(e) => patch({ recurrence: { kind: 'interval', intervalMinutes: Number(e.target.value) } })}
          placeholder="Interval minutes"
          className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1.5 text-[11px] font-mono text-zinc-200 focus:outline-none"
        />
      )}
      {attrs.recurrence.kind === 'cron' && (
        <input
          value={attrs.recurrence.cron ?? ''}
          onChange={(e) => patch({ recurrence: { kind: 'cron', cron: e.target.value } })}
          placeholder="cron e.g. 0 6 * * *"
          className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1.5 text-[11px] font-mono text-zinc-200 focus:outline-none"
        />
      )}

      {/* Tags */}
      <div>
        <div className="flex flex-wrap gap-1 mb-1">
          {attrs.tags.map((t) => (
            <span key={t} className="px-2 py-0.5 bg-zinc-800 text-[10px] text-zinc-300 rounded-full flex items-center gap-1">
              {t}
              <button onClick={() => patch({ tags: attrs.tags.filter((x) => x !== t) })} className="text-zinc-500 hover:text-white"><X size={9} /></button>
            </span>
          ))}
        </div>
        <input
          value={tagInput}
          onChange={(e) => setTagInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(tagInput); } }}
          list="known-tags"
          placeholder="add tag + Enter"
          className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1.5 text-[11px] text-zinc-200 focus:outline-none"
        />
        <datalist id="known-tags">
          {knownTags.map((t) => <option key={t} value={t} />)}
        </datalist>
      </div>

      {/* Advanced */}
      <button onClick={() => setAdvanced((v) => !v)} className="flex items-center gap-1 text-[10px] text-zinc-500 hover:text-zinc-300">
        {advanced ? <ChevronUp size={12} /> : <ChevronDown size={12} />} Advanced
      </button>
      {advanced && (
        <div className="space-y-2 border-l border-zinc-800 pl-2">
          <label className="block text-[10px] text-zinc-500">Deadline
            <input type="datetime-local" onChange={(e) => patch({ deadline: e.target.value || undefined })}
              className="w-full mt-0.5 bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-[11px] text-zinc-200 focus:outline-none" />
          </label>
          <label className="block text-[10px] text-zinc-500">Budget cap (tokens)
            <input type="number" value={attrs.budgetCap ?? ''} placeholder={String(budget)}
              onChange={(e) => patch({ budgetCap: e.target.value ? Number(e.target.value) : undefined })}
              className="w-full mt-0.5 bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-[11px] font-mono text-zinc-200 focus:outline-none" />
          </label>
            <label className="flex items-center gap-2 text-[10px] text-zinc-500">
              <input type="checkbox" checked={attrs.preemptible ?? false} onChange={(e) => patch({ preemptible: e.target.checked })} />
              Preemptible override
            </label>
            <label className="block text-[10px] text-zinc-500">Resume from checkpoint
              <input type="text" value={resumeFrom} placeholder="checkpoint iteration (optional)"
                onChange={(e) => setResumeFrom(e.target.value)}
                className="w-full mt-0.5 bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-[11px] font-mono text-zinc-200 focus:outline-none" />
            </label>
        </div>
      )}

      {/* Policy summary + priority */}
      <div className="flex flex-wrap gap-1">
        {summary.map((c) => (
          <span key={c} className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 text-[9px] text-zinc-400 rounded font-mono">{c}</span>
        ))}
      </div>
      <div className="flex items-center justify-between text-[10px] text-zinc-500 font-mono">
        <span>priority ≈ <span className="text-zinc-200">{priority}</span></span>
        <span>budget ≈ <span className="text-amber-400">{budget.toLocaleString()}</span> tk</span>
      </div>

      {error && <div className="text-[10px] text-red-400 font-mono">{error}</div>}

      <button
        onClick={launch}
        disabled={loading || !prompt.trim()}
        className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white py-2.5 rounded text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition"
      >
        <Send size={13} />
        {loading ? 'Launching…' : 'Launch Mission'}
      </button>
    </div>
  );
}
