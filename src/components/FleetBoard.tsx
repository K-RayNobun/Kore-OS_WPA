import { useEffect, useMemo, useState } from 'react';
import type { Mission, MissionStatus, Quadrant } from '../types';
import { MissionCard } from './MissionCard';
import { quadrant } from '../policy';
import { Filter, ArrowDownWideNarrow } from 'lucide-react';
import { useStore, storeApi } from '../store';
import { STATUS_LABEL, cx } from './ui-lib';

type SortKey = 'priority' | 'status' | 'recent';
type StatusFilter = MissionStatus | 'ALL';

const ALL_STATUSES: MissionStatus[] = ['RUNNING', 'AWAITING_HUMAN', 'QUEUED', 'PAUSED', 'CHECKPOINTING', 'INTERRUPTED', 'COMPLETED', 'FAILED'];

export function FleetBoard({ onOpen }: { onOpen: (m: Mission) => void }) {
  const [filter, setFilter] = useState('');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [matrix, setMatrix] = useState(false);
  const [sort, setSort] = useState<SortKey>('priority');
  const missions = useStore((s) => Object.values(s.missions), (a, b) => a.length === b.length);
  const focused = useStore((s) => s.focusedMissionId);

  // Scroll the focused card into view as the operator moves with J/K.
  useEffect(() => {
    if (!focused) return;
    const el = document.querySelector(`[data-mid="${CSS.escape(focused)}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [focused]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const m of missions) c[m.status] = (c[m.status] ?? 0) + 1;
    return c;
  }, [missions]);

  const filtered = useMemo(() => {
    let list = missions;
    if (status !== 'ALL') list = list.filter((m) => m.status === status);
    if (filter) list = list.filter((m) =>
      m.prompt.toLowerCase().includes(filter.toLowerCase()) ||
      (m.attributes?.tags ?? []).some((t) => t.includes(filter.toLowerCase())),
    );
    const rank: Record<string, number> = { RUNNING: 0, AWAITING_HUMAN: 1, INTERRUPTED: 2, CHECKPOINTING: 3, QUEUED: 4, PAUSED: 5, FAILED: 6, COMPLETED: 7 };
    return [...list].sort((a, b) => {
      if (sort === 'priority') return b.priority - a.priority;
      if (sort === 'status') return (rank[a.status] - rank[b.status]) || (b.priority - a.priority);
      return (b.startedAt ? Date.parse(b.startedAt) : 0) - (a.startedAt ? Date.parse(a.startedAt) : 0);
    });
  }, [missions, filter, status, sort]);

  // Keep the store's ordered id list in sync so the keyboard layer can navigate it.
  // (Must run AFTER `filtered` is declared — moved below its definition to fix
  // the TDZ violation "Block-scoped variable 'filtered' used before its
  // declaration" reported by tsc.)
  useEffect(() => {
    storeApi.setFleetOrder(filtered.map((m) => m.missionId));
  }, [filtered]);

  if (matrix) {
    return <EisenhowerMatrix missions={missions} onOpen={onOpen} onClose={() => setMatrix(false)} />;
  }

  return (
    <div className="p-3 space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Filter size={12} className="absolute left-2.5 top-2.5 text-zinc-600" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter by prompt or #tag"
            className="w-full bg-zinc-900 border border-zinc-800 rounded-lg pl-8 pr-2 py-2 text-[11px] text-zinc-200 focus:outline-none focus:border-zinc-700"
          />
        </div>
        <div className="relative">
          <ArrowDownWideNarrow size={12} className="absolute left-2 top-2.5 text-zinc-600 pointer-events-none" />
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="appearance-none bg-zinc-900 border border-zinc-800 rounded-lg pl-7 pr-6 py-2 text-[10px] text-zinc-300 focus:outline-none">
            <option value="priority">Priority</option>
            <option value="status">Status</option>
            <option value="recent">Recent</option>
          </select>
        </div>
        <button onClick={() => setMatrix(true)} className="px-2.5 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-[10px] text-zinc-300 hover:border-zinc-700">Matrix</button>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-0.5 px-0.5">
        <FilterChip active={status === 'ALL'} onClick={() => setStatus('ALL')} label={`All · ${missions.length}`} />
        {ALL_STATUSES.filter((s) => (counts[s] ?? 0) > 0).map((s) => (
          <FilterChip key={s} active={status === s} onClick={() => setStatus(s)} label={`${STATUS_LABEL[s]} · ${counts[s]}`} />
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="text-[10px] text-zinc-600 font-mono p-6 text-center">No missions match this view.</div>
      ) : (
        <div className="space-y-2">
          {filtered.map((m) => (
            <MissionCard
              key={m.missionId}
              mission={m}
              focused={focused === m.missionId}
              onOpen={() => { storeApi.setFocusedMission(m.missionId); onOpen(m); }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function FilterChip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'shrink-0 px-2.5 py-1 rounded-full text-[9px] font-mono border transition select-none',
        active ? 'bg-emerald-600/20 border-emerald-600 text-emerald-300' : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:border-zinc-700',
      )}
    >
      {label}
    </button>
  );
}

function EisenhowerMatrix({ missions, onOpen, onClose }: { missions: Mission[]; onOpen: (m: Mission) => void; onClose: () => void }) {
  const cells: Record<Quadrant, Mission[]> = { Q1: [], Q2: [], Q3: [], Q4: [] };
  for (const m of missions) cells[quadrant(m.attributes?.urgency ?? 0, m.attributes?.importance ?? 0)].push(m);
  const order: Quadrant[] = ['Q2', 'Q1', 'Q4', 'Q3'];
  const meta: Record<Quadrant, { t: string; s: string }> = {
    Q1: { t: 'Do now', s: 'urgent + important' },
    Q2: { t: 'Schedule', s: 'important, not urgent' },
    Q3: { t: 'Quick lane', s: 'urgent, not important' },
    Q4: { t: 'Free-time', s: 'opportunistic' },
  };
  return (
    <div className="p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] text-zinc-500 uppercase tracking-wider">Eisenhower matrix</span>
        <button onClick={onClose} className="text-[10px] text-zinc-400 hover:text-white">List</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {order.map((q) => (
          <div key={q} className="border border-zinc-800 rounded-lg p-2 min-h-[140px] bg-zinc-950/40">
            <div className="text-[10px] font-bold text-zinc-300">{q} · {meta[q].t}</div>
            <div className="text-[8px] text-zinc-600 mb-1.5">{meta[q].s}</div>
            <div className="space-y-1.5">
              {cells[q].map((m) => (
                <button key={m.missionId} onClick={() => onOpen(m)} className="block w-full text-left p-1.5 bg-zinc-900/50 border border-zinc-800 rounded text-[10px] text-zinc-200 truncate hover:border-zinc-700">
                  {m.prompt || m.missionId}
                </button>
              ))}
              {cells[q].length === 0 && <div className="text-[9px] text-zinc-700">—</div>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
