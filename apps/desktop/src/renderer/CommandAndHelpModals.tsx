import { useEffect, useState } from 'react';

/** Single executable command entry surfaced in the Desktop Command Palette (E-10). */
export interface CommandActionItem {
  id: string;
  label: string;
  shortcut?: string;
  section: 'Navigation' | 'Quick Action';
  run: () => void;
}

const SHORTCUT_GUIDE: readonly { keys: string; description: string }[] = [
  { keys: 'Ctrl + Alt + N', description: 'Global Quick Add (even when window is hidden)' },
  { keys: 'Ctrl + N', description: 'Open Quick Add transaction modal' },
  { keys: 'Ctrl + K', description: 'Open Command Palette (jump or trigger action)' },
  { keys: 'Ctrl + Shift + H', description: 'Toggle Privacy Mode (mask currency amounts)' },
  { keys: '?', description: 'Open or close this Keyboard Cheat Sheet' },
  { keys: 'Esc', description: 'Close active dialog or palette' },
];

/** Desktop Command Palette modal (`Ctrl+K`) covering navigation and quick actions (E-10). */
export function CommandPaletteModal(props: {
  open: boolean;
  actions: readonly CommandActionItem[];
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (props.open) {
      setQuery('');
    }
  }, [props.open]);

  if (!props.open) return null;

  const q = query.trim().toLowerCase();
  const filtered = q
    ? props.actions.filter(
        (a) => a.label.toLowerCase().includes(q) || a.section.toLowerCase().includes(q),
      )
    : props.actions;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-20"
    >
      <div className="w-full max-w-lg rounded-2xl border border-line bg-surface p-4 text-ink shadow-pop">
        <div className="mb-3 flex items-center gap-2">
          <input
            type="text"
            autoFocus
            aria-label="Command search"
            placeholder="Type a command or screen name..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filtered[0]) {
                e.preventDefault();
                filtered[0].run();
                props.onClose();
              } else if (e.key === 'Escape') {
                props.onClose();
              }
            }}
            className="input flex-1"
          />
          <button type="button" onClick={props.onClose} className="btn btn-secondary text-xs">
            Esc
          </button>
        </div>

        <div className="max-h-72 space-y-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="p-2 text-xs text-ink-muted">No matching commands.</p>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  item.run();
                  props.onClose();
                }}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
              >
                <span>
                  <span className="mr-2 text-xs text-ink-muted">[{item.section}]</span>
                  <span className="font-medium text-ink">{item.label}</span>
                </span>
                {item.shortcut ? (
                  <kbd className="rounded border border-line-subtle bg-raised px-1.5 py-0.5 font-mono text-xs text-ink-muted">
                    {item.shortcut}
                  </kbd>
                ) : null}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/** Keyboard shortcuts cheat sheet modal toggled with `?` (E-10). */
export function KeyboardCheatSheetModal(props: { open: boolean; onClose: () => void }) {
  if (!props.open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts Cheat Sheet"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-md space-y-3 rounded-2xl border border-line bg-surface p-6 text-ink shadow-pop">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-ink">Keyboard Shortcuts</h3>
          <button type="button" onClick={props.onClose} className="text-sm text-ink-muted">
            Close
          </button>
        </div>
        <div className="space-y-2">
          {SHORTCUT_GUIDE.map((item) => (
            <div
              key={item.keys}
              className="flex items-center justify-between border-b border-line-subtle pb-2 text-sm"
            >
              <span className="text-ink-2">{item.description}</span>
              <kbd className="rounded border border-line-subtle bg-raised px-2 py-0.5 font-mono text-xs font-semibold text-accent-text">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
