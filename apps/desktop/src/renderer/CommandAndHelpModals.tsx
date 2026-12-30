import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Command, Keyboard, Search } from 'lucide-react';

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

/** Desktop Command Palette modal (`Ctrl+K`) with Aceternity frosted-glass spring motion. */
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

  const q = query.trim().toLowerCase();
  const filtered = q
    ? props.actions.filter(
        (a) => a.label.toLowerCase().includes(q) || a.section.toLowerCase().includes(q),
      )
    : props.actions;

  return (
    <AnimatePresence>
      {props.open ? (
        <motion.div
          key="cmd-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Command Palette"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={props.onClose}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 p-4 pt-20 backdrop-blur-sm"
        >
          <motion.div
            key="cmd-panel"
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-line bg-surface/95 p-4 text-ink shadow-pop backdrop-blur-xl"
          >
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-line-subtle bg-raised px-3 py-1">
              <Search className="size-4 shrink-0 text-ink-muted" />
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
                className="w-full bg-transparent py-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none"
              />
              <button
                type="button"
                onClick={props.onClose}
                className="rounded border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-muted hover:text-ink"
              >
                Esc
              </button>
            </div>

            <div className="max-h-72 space-y-1 overflow-y-auto">
              {filtered.length === 0 ? (
                <p className="p-3 text-center text-xs text-ink-muted">No matching commands.</p>
              ) : (
                filtered.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      item.run();
                      props.onClose();
                    }}
                    className="group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition hover:bg-hover"
                  >
                    <span className="flex items-center gap-2.5">
                      <Command className="size-3.5 text-ink-muted group-hover:text-accent-text" />
                      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                        {item.section}
                      </span>
                      <span className="font-medium text-ink">{item.label}</span>
                    </span>
                    {item.shortcut ? (
                      <kbd className="rounded border border-line-subtle bg-raised px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                        {item.shortcut}
                      </kbd>
                    ) : null}
                  </button>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/** Keyboard shortcuts cheat sheet modal toggled with `?` (E-10). */
export function KeyboardCheatSheetModal(props: { open: boolean; onClose: () => void }) {
  return (
    <AnimatePresence>
      {props.open ? (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard Shortcuts Cheat Sheet"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={props.onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-surface/95 p-6 text-ink shadow-pop backdrop-blur-xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Keyboard className="size-4 text-accent-text" />
                <h2 className="font-display text-lg font-semibold text-accent-text">
                  Keyboard Shortcuts
                </h2>
              </div>
              <button type="button" onClick={props.onClose} className="btn btn-secondary text-xs">
                Close
              </button>
            </div>
            <ul className="space-y-2 text-xs">
              {SHORTCUT_GUIDE.map((entry) => (
                <li
                  key={entry.keys}
                  className="flex items-center justify-between gap-3 rounded-lg border border-line-subtle bg-raised px-3 py-2.5"
                >
                  <span className="text-ink-2">{entry.description}</span>
                  <kbd className="whitespace-nowrap rounded border border-line bg-surface px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-text">
                    {entry.keys}
                  </kbd>
                </li>
              ))}
            </ul>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
