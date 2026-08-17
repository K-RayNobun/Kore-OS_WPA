import { Modal } from './ui';

const ROWS: [string, string][] = [
  ['New mission', '⌘ / Ctrl + N'],
  ['Command palette', '⌘ / Ctrl + K'],
  ['Show shortcuts', '?'],
  ['Switch tab', '1 – 5'],
  ['Navigate fleet', 'J / K  or  ↑ / ↓'],
  ['Open focused mission', 'Enter'],
  ['Close overlay', 'Esc'],
];

export function ShortcutHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <Modal open onClose={onClose} title="Keyboard shortcuts" maxWidth="max-w-sm">
      <div className="p-3 space-y-1">
        {ROWS.map(([label, key]) => (
          <div key={label} className="flex items-center justify-between py-1.5 border-b border-zinc-900 last:border-0">
            <span className="text-[11px] text-zinc-300">{label}</span>
            <kbd className="text-[10px] font-mono text-zinc-300 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-0.5">{key}</kbd>
          </div>
        ))}
      </div>
    </Modal>
  );
}
