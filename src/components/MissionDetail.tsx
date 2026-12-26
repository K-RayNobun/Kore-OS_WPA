import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { X, Pause, Play, Ban, Zap, OctagonX, ChevronUp, ChevronDown, GitCommitVertical } from 'lucide-react';
import type { ApiCtx } from '../api';
import {
  pauseMission, resumeMission, cancelMission, interruptMission, setMissionPriority,
  getMissionArtifacts, downloadArtifact,
} from '../api';
import type { Mission, ArtifactRecord, TimelineEntry, CognitionEntry } from '../types';
import { useStore } from '../store';
import { quadrant, QUADRANT_META, policySummary } from '../policy';
import { relativeTime, formatTokens } from '../format';
import { StatusBadge, EmptyState } from './ui';
import { cx } from './ui-lib';

function ConfirmButton({ label, icon, danger, onConfirm }: { label: string; icon: ReactNode; danger?: boolean; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      onClick={() => (armed ? onConfirm() : setArmed(true))}
      className={cx(
        'flex items-center justify-center gap-1 py-2.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition select-none',
        armed
          ? 'bg-red-600 text-white'
          : danger
            ? 'bg-red-950/60 text-red-400 border border-red-900 hover:bg-red-900'
            : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700 border border-zinc-800',
      )}
    >
      {icon}{armed ? 'Confirm' : label}
    </button>
  );
}

export function MissionDetail({ ctx, mission, onClose }: { ctx: ApiCtx; mission: Mission; onClose: () => void }) {
  const [tab, setTab] = useState<'cognition' | 'timeline' | 'artifacts'>('cognition');
  const [artifacts, setArtifacts] = useState<ArtifactRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const cognition = useStore((s) => s.cognition[mission.missionId] ?? EMPTY_COG);
  const timeline = useStore((s) => s.timeline[mission.missionId] ?? EMPTY_TL);
  const attrs = mission.attributes;
  const q = quadrant(attrs?.urgency ?? 0, attrs?.importance ?? 0);
  const summary = useMemo(() => (attrs ? policySummary(attrs) : []), [attrs]);

  useEffect(() => {
    let live = true;
    const load = () => getMissionArtifacts(ctx, mission.missionId).then((a) => { if (live) setArtifacts(a); });
    load();
    const id = setInterval(load, 5000);
    return () => { live = false; clearInterval(id); };
  }, [ctx, mission.missionId]);

  const run = async (fn: () => Promise<Response>) => {
    setBusy(true);
    try { await fn(); } catch { /* surfaced via alerts */ }
    setBusy(false);
  };

  const canPause = mission.status === 'RUNNING' || mission.status === 'QUEUED';
  const canResume = mission.status === 'PAUSED' || mission.status === 'INTERRUPTED';

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-black/80" onClick={onClose}>
      <div className="mt-auto bg-zinc-950 border-t border-zinc-800 rounded-t-2xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="p-3 border-b border-zinc-900 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-sm text-zinc-100 font-medium line-clamp-2 leading-snug">{mission.prompt || mission.missionId}</div>
            <div className="flex items-center gap-2 mt-1.5 text-[9px] text-zinc-500 font-mono flex-wrap">
              <StatusBadge status={mission.status} />
              <span className={`font-bold ${QUADRANT_META[q].color}`}>{q} {QUADRANT_META[q].label}</span>
              <span>· p{mission.priority}</span>
              {mission.latestCheckpointIteration != null && (
                <span className="flex items-center gap-0.5 text-indigo-300"><GitCommitVertical size={10} />ckpt {mission.latestCheckpointIteration}</span>
              )}
            </div>
          </div>
          <button onClick={onClose} className="text-zinc-500 hover:text-white" aria-label="Close"><X size={16} /></button>
        </div>

        {summary.length > 0 && (
          <div className="px-3 pt-2 flex flex-wrap gap-1">
            {summary.map((c) => <span key={c} className="px-1.5 py-0.5 bg-zinc-900 border border-zinc-800 text-[9px] text-zinc-400 rounded font-mono">{c}</span>)}
          </div>
        )}

        <div className="p-3 grid grid-cols-2 gap-2">
          {canPause && (
            <button disabled={busy} onClick={() => run(() => pauseMission(ctx, mission.missionId))} className="col-span-2 flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-[11px] font-bold uppercase tracking-wider bg-zinc-800 text-zinc-200 hover:bg-zinc-700">
              <Pause size={13} /> Pause
            </button>
          )}
          {canResume && (
            <button disabled={busy} onClick={() => run(() => resumeMission(ctx, mission.missionId))} className="col-span-2 flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-[11px] font-bold uppercase tracking-wider bg-emerald-700 text-white hover:bg-emerald-600">
              <Play size={13} /> Resume
            </button>
          )}
          <PriorityControl ctx={ctx} mission={mission} disabled={busy} />
          <ConfirmButton label="Interrupt" icon={<OctagonX size={12} />} onConfirm={() => run(() => interruptMission(ctx, mission.missionId))} />
          <ConfirmButton label="Cancel" danger icon={<Ban size={12} />} onConfirm={() => run(() => cancelMission(ctx, mission.missionId))} />
        </div>

        {mission.budgetAllocated ? (
          <div className="px-3 pb-2">
            <div className="w-full bg-zinc-800 h-1.5 rounded-full overflow-hidden">
              <div className="h-full bg-amber-500" style={{ width: `${Math.min(100, Math.round(((mission.budgetConsumed ?? 0) / mission.budgetAllocated) * 100))}%` }} />
            </div>
            <div className="text-[9px] text-zinc-600 font-mono mt-0.5">{formatTokens(mission.budgetConsumed ?? 0)} / {formatTokens(mission.budgetAllocated)} tokens</div>
          </div>
        ) : null}

        <div className="flex border-y border-zinc-900 text-[10px] uppercase tracking-wider">
          {(['cognition', 'timeline', 'artifacts'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={cx('flex-1 py-2.5 font-bold transition', tab === t ? 'text-emerald-400 border-b-2 border-emerald-500' : 'text-zinc-500 hover:text-zinc-300')}>{t}</button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-3 min-h-0">
          {tab === 'cognition' && <CognitionList entries={cognition} />}
          {tab === 'timeline' && <TimelineList entries={timeline} />}
          {tab === 'artifacts' && <ArtifactList ctx={ctx} artifacts={artifacts} />}
        </div>
      </div>
    </div>
  );
}

const EMPTY_COG: CognitionEntry[] = [];
const EMPTY_TL: TimelineEntry[] = [];

function PriorityControl({ ctx, mission, disabled }: { ctx: ApiCtx; mission: Mission; disabled: boolean }) {
  const bump = (delta: number) => setMissionPriority(ctx, mission.missionId, mission.priority + delta).catch(() => {});
  return (
    <div className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 border border-zinc-800">
      <Zap size={12} className="text-amber-400" />
      <button disabled={disabled} onClick={() => bump(10)} className="p-0.5 hover:text-emerald-400" aria-label="Increase priority"><ChevronUp size={14} /></button>
      <span className="text-[10px] font-mono w-6 text-center">{mission.priority}</span>
      <button disabled={disabled} onClick={() => bump(-10)} className="p-0.5 hover:text-amber-400" aria-label="Decrease priority"><ChevronDown size={14} /></button>
    </div>
  );
}

function CognitionList({ entries }: { entries: CognitionEntry[] }) {
  if (entries.length === 0) return <EmptyState title="No cognition frames yet." />;
  return (
    <div className="space-y-2 font-mono text-[10px]">
      {entries.slice().reverse().map((e, i) => (
        <div key={i} className="border-b border-zinc-900 pb-1.5">
          <div className="text-emerald-400"><span className="text-zinc-600">INTENT:</span> {e.intent}</div>
          {e.rationale && <div className="text-zinc-400 whitespace-pre-wrap leading-relaxed">{e.rationale}</div>}
          <div className="text-zinc-700 text-[8px]">{relativeTime(e.t)}</div>
        </div>
      ))}
    </div>
  );
}

function TimelineList({ entries }: { entries: TimelineEntry[] }) {
  if (entries.length === 0) return <EmptyState title="No timeline events yet." />;
  const color: Record<string, string> = {
    state_change: 'text-emerald-400', checkpoint: 'text-indigo-400', tool: 'text-cyan-400',
    interruption: 'text-orange-400', budget: 'text-amber-400', artifact: 'text-zinc-300', cognition: 'text-zinc-500', alert: 'text-red-400',
  };
  return (
    <div className="space-y-1.5 font-mono text-[10px]">
      {entries.slice().reverse().map((e) => (
        <div key={e.id} className="flex items-start gap-2">
          <span className="text-zinc-700 text-[8px] shrink-0 w-12">{relativeTime(e.t)}</span>
          <span className={color[e.kind] ?? 'text-zinc-400'}>{e.label}{e.detail ? ` · ${e.detail}` : ''}</span>
        </div>
      ))}
    </div>
  );
}

// The download route requires the core token, so a plain link would only get a 401:
// the file is fetched with the authenticated client and saved through an object URL.
function ArtifactRow({ ctx, artifact }: { ctx: ApiCtx; artifact: ArtifactRecord }) {
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    try {
      await downloadArtifact(ctx, artifact);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed');
    }
  };

  return (
    <button onClick={save} className="w-full flex items-center justify-between p-2.5 bg-zinc-900/40 border border-zinc-800 rounded-lg text-[11px] hover:border-zinc-700 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-zinc-200 font-mono truncate">{artifact.filename}</span>
        {error && <span className="block text-red-400 text-[9px] font-mono">{error}</span>}
      </span>
      <span className="text-zinc-600 text-[9px] shrink-0 ml-2">{artifact.mimeType}</span>
    </button>
  );
}

function ArtifactList({ ctx, artifacts }: { ctx: ApiCtx; artifacts: ArtifactRecord[] }) {
  if (artifacts.length === 0) return <EmptyState title="No artifacts yet." />;
  return (
    <div className="space-y-1.5">
      {artifacts.map((a) => <ArtifactRow key={a.id} ctx={ctx} artifact={a} />)}
    </div>
  );
}


