import { useEffect, useMemo, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Search, CornerDownLeft, LayoutGrid, Radio, CalendarClock, Droplet, Settings, Plus } from 'lucide-react';
import { useStore } from '../store';
import type { NavTab } from '../types';
import { Modal, cx } from './ui';

interface Cmd {
  id: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  run: () => void;
}

export function CommandPalette({
  open, onClose, onTab, onNew, onOpenMission,
}: {
  open: boolean;
  onClose: () => void;
  onTab: (t: NavTab) => void;
  onNew: () => void;
  onOpenMission: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const missions = useStore((s) => Object.values(s.missions), (a, b) => a.length === b.length);

  useEffect(() => {
    if (open) {
      setQ('');
      setSel(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const commands = useMemo<Cmd[]>(() => {
    const list: Cmd[] = [];
    const tabs: { key: NavTab; label: string; icon: LucideIcon }[] = [
      { key: 'fleet', label: 'Go to Fleet', icon: LayoutGrid },
      { key: 'monitor', label: 'Go to Monitor', icon: Radio },
      { key: 'schedules', label: 'Go to Schedules', icon: CalendarClock },
      { key: 'budget', label: 'Go to Budget', icon: Droplet },
      { key: 'settings', label: 'Go to Settings', icon: Settings },
    ];
    for (const t of tabs) list.push({ id: `tab-${t.key}`, label: t.label, icon: t.icon, run: () => { onTab(t.key); onClose(); } });
    list.push({ id: 'new', label: 'New Mission', icon: Plus, run: () => { onNew(); onClose(); } });
    for (const m of missions.slice(0, 12)) {
      list.push({ id: `m-${m.missionId}`, label: `Open ${m.prompt || m.missionId}`, hint: m.missionId, icon: LayoutGrid, run: () => { onOpenMission(m.missionId); onClose(); } });
    }
    return list;
  }, [missions, onTab, onNew, onOpenMission, onClose]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return commands;
    return commands.filter((c) => c.label.toLowerCase().includes(s) || (c.hint ?? '').toLowerCase().includes(s));
  }, [q, commands]);

  useEffect(() => { setSel(0); }, [q]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((i) => Math.min(filtered.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); filtered[sel]?.run(); }
  };

  if (!open) return null;

  return (
    <Modal open onClose={onClose} maxWidth="max-w-md">
      <div className="p-3">
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-2.5 text-zinc-600" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="Type a command or search missions…"
            className="w-full bg-zinc-900 border border-zinc-800 rounded-lg pl-8 pr-2 py-2 text-xs text-zinc-200 focus:outline-none focus:border-emerald-700"
          />
        </div>
        <div className="mt-2 max-h-[50vh] overflow-y-auto">
          {filtered.length === 0 && <div className="text-[10px] text-zinc-600 p-3 text-center">No matches</div>}
          {filtered.map((c, i) => (
            <button
              key={c.id}
              onMouseEnter={() => setSel(i)}
              onClick={c.run}
              className={cx('w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left transition', i === sel ? 'bg-zinc-800' : 'hover:bg-zinc-900')}
            >
              <c.icon size={13} className="text-zinc-500 shrink-0" />
              <span className="text-[11px] text-zinc-200 truncate flex-1">{c.label}</span>
              {c.hint && <span className="text-[8px] font-mono text-zinc-600 truncate max-w-[8rem]">{c.hint}</span>}
              {i === sel && <CornerDownLeft size={12} className="text-zinc-600 shrink-0" />}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
