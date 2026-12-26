import type { Mission } from '../types';
import { quadrant, QUADRANT_META, recurrenceLabel } from '../policy';
import { formatTokens } from '../format';
import { Repeat, Clock, Zap, ListChecks } from 'lucide-react';
import { StatusBadge } from './ui';
import { cx } from './ui-lib';

export function MissionCard({ mission, onOpen, focused }: { mission: Mission; onOpen: () => void; focused?: boolean }) {
  const attrs = mission.attributes || ({ urgency: 0, importance: 0, tags: [] } as unknown as Mission['attributes']);
  const q = quadrant(attrs.urgency ?? 0, attrs.importance ?? 0);
  const rec = attrs.recurrence ? recurrenceLabel(attrs) : null;
  const allocated = mission.budgetAllocated ?? 0;
  const consumed = mission.budgetConsumed ?? 0;
  const budgetPct = allocated > 0 ? Math.min(100, Math.round((consumed / allocated) * 100)) : 0;
  const progress = mission.tasksTotal ? Math.round(((mission.tasksDone ?? 0) / mission.tasksTotal) * 100) : null;

  return (
    <button
      data-mid={mission.missionId}
      onClick={onOpen}
      className={cx(
        'text-left w-full p-3 bg-zinc-900/40 border rounded-xl transition space-y-2',
        focused ? 'border-emerald-500 ring-1 ring-emerald-500/50 bg-zinc-900/70' : 'border-zinc-800 hover:border-zinc-700 hover:bg-zinc-900/70',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] text-zinc-100 font-medium line-clamp-2 leading-snug">{mission.prompt || mission.missionId}</div>
          <div className="text-[9px] text-zinc-600 font-mono mt-0.5 truncate">{mission.missionId}</div>
        </div>
        <StatusBadge status={mission.status} className="shrink-0" />
      </div>

      <div className="flex items-center gap-2 text-[9px] flex-wrap">
        <span className={`font-bold ${QUADRANT_META[q].color}`}>{q}</span>
        <span className="text-zinc-600 flex items-center gap-0.5"><Zap size={9} /> p{mission.priority}</span>
        {rec && <span className="text-zinc-500 flex items-center gap-0.5"><Repeat size={9} /> {rec}</span>}
        {attrs.durationClass === 'long' && <span className="text-zinc-500 flex items-center gap-0.5"><Clock size={9} /> long</span>}
        {(attrs.tags ?? []).slice(0, 3).map((t) => (
          <span key={t} className="px-1 bg-zinc-800 text-zinc-400 rounded">#{t}</span>
        ))}
      </div>

      {mission.lastCognition && (
        <div className="text-[10px] text-zinc-500 font-mono truncate">› {mission.lastCognition}</div>
      )}

      {(allocated > 0 || progress != null) && (
        <div className="flex items-center gap-3">
          {allocated > 0 && (
            <div className="flex-1 min-w-0">
              <div className="w-full bg-zinc-800 h-1 rounded-full overflow-hidden">
                <div className={`h-full ${budgetPct > 90 ? 'bg-red-500' : 'bg-amber-500'}`} style={{ width: `${budgetPct}%` }} />
              </div>
              <div className="text-[8px] text-zinc-600 font-mono mt-0.5">{formatTokens(consumed)}/{formatTokens(allocated)} tk</div>
            </div>
          )}
          {progress != null && (
            <span className="text-[9px] text-zinc-500 font-mono flex items-center gap-0.5"><ListChecks size={9} />{progress}%</span>
          )}
        </div>
      )}
    </button>
  );
}
