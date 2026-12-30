import { motion } from 'framer-motion';

interface ProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  label: string;
  sublabel?: string;
}

/** Circular SVG radial gauge for savings rate / budget health. */
export function ProgressRing({
  percent,
  size = 92,
  strokeWidth = 8,
  label,
  sublabel,
}: ProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const strokeColor =
    clamped >= 20 ? 'var(--positive)' : clamped >= 5 ? 'var(--accent)' : 'var(--danger)';

  return (
    <div className="flex items-center gap-3">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth={strokeWidth}
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circ}
            initial={{ strokeDashoffset: circ }}
            animate={{ strokeDashoffset: circ - (clamped / 100) * circ }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="num text-sm font-bold text-ink">{Math.round(clamped)}%</span>
        </div>
      </div>
      <div className="min-w-0">
        <div className="text-xs font-semibold text-ink">{label}</div>
        {sublabel ? <div className="mt-0.5 text-[11px] text-ink-muted">{sublabel}</div> : null}
      </div>
    </div>
  );
}
