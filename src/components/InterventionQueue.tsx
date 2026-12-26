import { useEffect, useState } from 'react';
import { ShieldCheck, HelpCircle, OctagonX, ChevronLeft, ChevronRight, ChevronDown, Minus } from 'lucide-react';
import type { ApiCtx } from '../api';
import { resolveIntervention, ensureOk } from '../api';
import type { Intervention } from '../types';
import { useStore, storeApi } from '../store';

export function InterventionQueue({ ctx }: { ctx: ApiCtx }) {
  const interventions = useStore((s) => s.interventions);
  const [idx, setIdx] = useState(0);
  const [minimized, setMinimized] = useState(false);

  const safeIdx = Math.min(idx, Math.max(0, interventions.length - 1));
  const current = interventions[safeIdx];

  useEffect(() => { if (idx > interventions.length - 1) setIdx(Math.max(0, interventions.length - 1)); }, [interventions.length, idx]);

  if (interventions.length === 0) return null;

  if (minimized) {
    return (
      <button
        onClick={() => setMinimized(false)}
        className="fixed inset-x-3 bottom-[4.5rem] md:inset-x-auto md:bottom-4 md:right-4 z-40 flex items-center gap-2 px-3 py-2.5 rounded-xl bg-red-950 border border-red-800 text-red-200 text-[11px] font-semibold shadow-lg shadow-black/40"
      >
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
        </span>
        {interventions.length} action{interventions.length > 1 ? 's' : ''} required
        <ChevronUp2 />
      </button>
    );
  }

  if (!current) return null;
  return <Overlay ctx={ctx} iv={current} index={safeIdx} count={interventions.length} onPrev={() => setIdx((i) => Math.max(0, i - 1))} onNext={() => setIdx((i) => Math.min(interventions.length - 1, i + 1))} onMinimize={() => setMinimized(true)} />;
}

// small inline caret (avoids an extra import line for a 1-use icon)
function ChevronUp2() {
  return <ChevronDown size={14} className="rotate-180" />;
}

function Overlay({ ctx, iv, index, count, onPrev, onNext, onMinimize }: {
  ctx: ApiCtx; iv: Intervention; index: number; count: number;
  onPrev: () => void; onNext: () => void; onMinimize: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [text, setText] = useState('');

  const resolve = async (body: Omit<Parameters<typeof resolveIntervention>[1], 'sessionId'>) => {
    setBusy(true);
    setError('');
    const sessionId = iv.taskId || iv.missionId || '';
    try {
      // The intervention is only dismissed once the gateway has accepted the resolution:
      // a 400/503 used to drop it as if the mission had been released.
      await ensureOk(await resolveIntervention(ctx, { sessionId, ...body }));
      storeApi.dequeueIntervention(iv.key);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'La passerelle n\'a pas accepté la décision');
    }
    setBusy(false);
  };

  const isCaptcha = iv.type === 'captcha';
  const isClarify = iv.type === 'clarification';
  const isAwait = iv.type === 'awaiting_human';

  return (
    <div className="fixed inset-0 bg-black z-50 flex flex-col">
      <div className="bg-red-900 border-b border-red-700 text-red-100 text-[10px] py-2 text-center font-bold tracking-widest uppercase flex items-center justify-center gap-2">
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-300 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-red-400" />
        </span>
        Action required
        {error && <span role="alert" className="text-red-200 normal-case tracking-normal font-normal px-2">{error}</span>}
        {count > 1 && <span className="text-red-200/70 font-mono normal-case">· step {index + 1} of {count}</span>}
      </div>

      {count > 1 && (
        <div className="bg-red-950/60 border-b border-red-900 flex items-center justify-center gap-3 py-1 text-red-200/80">
          <button onClick={onPrev} disabled={index === 0} className="p-1 disabled:opacity-30"><ChevronLeft size={16} /></button>
          <span className="text-[10px] font-mono">{index + 1} / {count}</span>
          <button onClick={onNext} disabled={index === count - 1} className="p-1 disabled:opacity-30"><ChevronRight size={16} /></button>
        </div>
      )}

      <div className="absolute top-2 right-2 z-10">
        <button onClick={onMinimize} className="flex items-center gap-1 text-red-200/70 hover:text-white text-[10px] uppercase bg-red-950/60 border border-red-800 rounded-lg px-2 py-1">
          <Minus size={12} /> Minimize
        </button>
      </div>

      {isCaptcha && (
        <>
          <iframe src={iv.url || ''} className="w-full flex-1 bg-white border-none" sandbox="allow-scripts allow-same-origin allow-forms" />
          <div className="p-4 bg-zinc-950 border-t border-zinc-900 space-y-2">
            <button
              disabled={busy}
              onClick={() => resolve({ approved: true })}
              className="w-full bg-emerald-600 text-white py-3 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2"
            >
              <ShieldCheck size={16} /> {busy ? 'Resuming…' : 'Puzzle Resolved — Release Worker'}
            </button>
            <button disabled={busy} onClick={() => resolve({ approved: false })} className="w-full py-2 rounded-lg text-[10px] text-zinc-500 hover:text-red-400 uppercase">
              <OctagonX size={11} className="inline mr-1" /> Reject / give up
            </button>
          </div>
        </>
      )}

      {isClarify && (
        <div className="flex-1 flex flex-col items-center justify-center p-6 bg-zinc-950">
          <HelpCircle size={44} className="text-amber-500 mb-4" />
          <div className="text-sm text-zinc-200 font-medium text-center mb-5 max-w-md">{iv.question || 'Clarification required.'}</div>

          {(iv.choices ?? []).length > 0 && (
            <div className="flex flex-wrap gap-2 justify-center max-w-md mb-4">
              {iv.choices!.map((c) => (
                <button key={c} disabled={busy} onClick={() => resolve({ approved: true, choice: c })}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-xs font-mono rounded-lg border border-zinc-700">
                  {c}
                </button>
              ))}
            </div>
          )}

          <div className="w-full max-w-md">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && text.trim()) resolve({ approved: true, answer: text.trim() }); }}
              placeholder={iv.choices?.length ? 'or type a free-text answer…' : 'type your answer…'}
              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2.5 text-xs text-zinc-200 focus:outline-none focus:border-zinc-700"
            />
            <div className="flex gap-2 mt-2">
              <button disabled={busy || !text.trim()} onClick={() => resolve({ approved: true, answer: text.trim() })}
                className="flex-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white py-2.5 rounded-lg text-[10px] font-bold uppercase">
                Send answer
              </button>
              <button disabled={busy} onClick={() => resolve({ approved: false })} className="px-3 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 rounded-lg text-[10px] uppercase">
                Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {isAwait && !isCaptcha && !isClarify && (
        <div className="flex-1 flex flex-col items-center justify-center p-6 bg-zinc-950">
          <ShieldCheck size={44} className="text-amber-500 mb-4" />
          <div className="text-sm text-zinc-200 font-medium text-center mb-5">{iv.missionId ? `Mission ${iv.missionId} awaits input` : 'Awaiting human input…'}</div>
          <button disabled={busy} onClick={() => resolve({ approved: true })}
            className="px-6 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider">
            {busy ? 'Resuming…' : 'Release Worker'}
          </button>
          <button disabled={busy} onClick={() => resolve({ approved: false })} className="mt-2 text-[10px] text-zinc-500 hover:text-red-400 uppercase">
            <OctagonX size={11} className="inline mr-1" /> Reject
          </button>
        </div>
      )}
    </div>
  );
}
