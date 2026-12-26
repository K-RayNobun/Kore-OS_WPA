import { X, Info, TriangleAlert, OctagonAlert, BellRing } from 'lucide-react';
import { useStore, storeApi } from '../store';
import type { AlertSeverity } from '../types';
import { relativeTime } from '../format';
import { cx } from './ui-lib';

const SEV: Record<AlertSeverity, { icon: typeof Info; c: string; ring: string }> = {
  info: { icon: Info, c: 'text-cyan-400', ring: 'border-cyan-900 bg-cyan-950/30' },
  warning: { icon: TriangleAlert, c: 'text-amber-400', ring: 'border-amber-900 bg-amber-950/30' },
  critical: { icon: OctagonAlert, c: 'text-red-400', ring: 'border-red-900 bg-red-950/30' },
};

export function AlertCenter({ onClose }: { onClose: () => void }) {
  const alerts = useStore((s) => s.alerts);
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-black/80" onClick={onClose}>
      <div className="mt-auto bg-zinc-950 border-t border-zinc-800 rounded-t-2xl max-h-[75vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="p-3 border-b border-zinc-900 flex items-center justify-between shrink-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5"><BellRing size={13} /> Alerts {alerts.length > 0 && <span className="text-zinc-600">· {alerts.length}</span>}</span>
          <div className="flex items-center gap-3">
            <button onClick={() => storeApi.markAlertsRead()} className="text-[9px] text-zinc-500 hover:text-white uppercase">Mark read</button>
            <button onClick={onClose} className="text-zinc-500 hover:text-white" aria-label="Close"><X size={15} /></button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5 min-h-0">
          {alerts.length === 0 && <div className="text-[10px] text-zinc-600 font-mono p-6 text-center">No alerts.</div>}
          {alerts.map((a) => {
            const sev = SEV[a.severity];
            const Icon = sev.icon;
            return (
              <div key={a.id} className={cx('flex items-start gap-2 p-2.5 rounded-lg border', a.read ? 'border-zinc-900 bg-zinc-900/20' : sev.ring)}>
                <Icon size={14} className={cx('mt-0.5 shrink-0', sev.c)} />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-zinc-200">{a.message}</div>
                  <div className="text-[8px] text-zinc-600 font-mono mt-0.5">{relativeTime(a.t)}{a.missionId ? ` · ${a.missionId}` : ''}</div>
                </div>
                {!a.read && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0 mt-1.5" />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
