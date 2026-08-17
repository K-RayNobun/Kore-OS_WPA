import { useEffect, useState } from 'react';
import { Activity, BookOpen, Paperclip } from 'lucide-react';
import { getDecisions, getProcesses, type ApiCtx } from '../api';
import type { DecisionRecord, ProcessRecord, ArtifactRecord } from '../types';
import { Surface, SectionTitle, EmptyState } from './ui';

export function JournalViewer({ ctx, missionId, artifacts = [] }: { ctx: ApiCtx; missionId?: string; artifacts?: ArtifactRecord[] }) {
  const [decisions, setDecisions] = useState<DecisionRecord[]>([]);
  const [processes, setProcesses] = useState<ProcessRecord[]>([]);
  const [selected, setSelected] = useState<DecisionRecord | null>(null);

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const [d, p] = await Promise.all([getDecisions(ctx, missionId), getProcesses(ctx)]);
        if (!live) return;
        setDecisions(d);
        setProcesses(p);
      } catch { /* surfaced via alerts */ }
    };
    load();
    const id = setInterval(load, 8000);
    return () => { live = false; clearInterval(id); };
  }, [ctx.baseUrl, ctx.token, missionId]);

  const artifactsFor = (id: string) => artifacts.filter((a) => String(a.taskId) === id);

  return (
    <Surface className="border-t-0 rounded-t-none">
      <div className="flex border-b border-zinc-900 text-[10px] uppercase tracking-wider">
        <div className="w-1/2 p-2.5 font-bold text-zinc-400 border-r border-zinc-900 flex items-center gap-1.5"><BookOpen size={12} /> Decisions</div>
        <div className="w-1/2 p-2.5 font-bold text-zinc-400 flex items-center gap-1.5"><Activity size={12} /> Processes</div>
      </div>
      <div className="flex overflow-hidden" style={{ maxHeight: '40vh' }}>
        <div className="w-1/2 overflow-y-auto border-r border-zinc-900 p-2 space-y-2">
          {decisions.length === 0 && <EmptyState title="No decisions." />}
          {decisions.map((d) => {
            const linked = artifactsFor(d.id);
            return (
              <div
                key={d.id}
                onClick={() => setSelected(d)}
                className={`p-2 rounded-lg text-xs cursor-pointer border transition ${selected?.id === d.id ? 'bg-zinc-800 border-zinc-700' : 'bg-zinc-900/40 border-zinc-800 hover:border-zinc-700'}`}
              >
                <div className="font-mono text-[10px] text-zinc-500">ID: {d.id}</div>
                <div className="text-zinc-200 font-medium truncate">{d.thought}</div>
                <div className="text-[10px] text-amber-500 mt-0.5">Action: {d.action || 'None (Reflection)'}</div>
                {linked.length > 0 && (
                  <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] text-cyan-400">
                    <Paperclip size={10} /> {linked.map((a) => a.filename).join(', ')}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="w-1/2 overflow-y-auto p-2 space-y-1.5">
          {processes.length === 0 && <EmptyState title="No processes." />}
          {processes.map((p) => (
            <div key={p.name} className="flex justify-between items-center p-1.5 bg-zinc-900/40 border border-zinc-800 rounded-lg text-xs font-mono">
              <span className="text-zinc-300 truncate max-w-[70%]">{p.name}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${p.status === 'RUNNING' ? 'bg-emerald-950 text-emerald-400' : 'bg-red-950 text-red-400'}`}>{p.status}</span>
            </div>
          ))}
        </div>
      </div>
    </Surface>
  );
}
