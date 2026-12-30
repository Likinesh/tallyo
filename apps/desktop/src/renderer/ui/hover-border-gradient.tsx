import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { cn } from './cn.js';

type Direction = 'TOP' | 'LEFT' | 'BOTTOM' | 'RIGHT';

const MOVING_MAP: Record<Direction, string> = {
  TOP: 'radial-gradient(28% 58% at 50% 0%, var(--accent) 0%, transparent 100%)',
  LEFT: 'radial-gradient(22% 48% at 0% 50%, var(--positive) 0%, transparent 100%)',
  BOTTOM: 'radial-gradient(28% 58% at 50% 100%, var(--accent) 0%, transparent 100%)',
  RIGHT: 'radial-gradient(22% 48% at 100% 50%, var(--positive) 0%, transparent 100%)',
};

interface HoverBorderGradientProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  innerClassName?: string;
  duration?: number;
}

/** Aceternity HoverBorderGradient button adapted for Tallyo's primary CTA. */
export function HoverBorderGradient({
  children,
  className,
  innerClassName,
  duration = 1.8,
  onMouseEnter,
  onMouseLeave,
  ...props
}: HoverBorderGradientProps) {
  const [hovered, setHovered] = useState(false);
  const [dir, setDir] = useState<Direction>('TOP');

  useEffect(() => {
    if (hovered) return;
    const dirs: Direction[] = ['TOP', 'LEFT', 'BOTTOM', 'RIGHT'];
    const id = window.setInterval(() => {
      setDir((prev) => dirs[(dirs.indexOf(prev) + 1) % dirs.length] ?? 'TOP');
    }, duration * 1000);
    return () => window.clearInterval(id);
  }, [hovered, duration]);

  return (
    <button
      type={props.type ?? 'button'}
      onMouseEnter={(e) => {
        setHovered(true);
        onMouseEnter?.(e);
      }}
      onMouseLeave={(e) => {
        setHovered(false);
        onMouseLeave?.(e);
      }}
      className={cn(
        'relative inline-flex items-center justify-center overflow-hidden rounded-[10px] border border-accent/25 bg-accent/10 p-[1.5px] transition hover:scale-[1.01] disabled:opacity-60 disabled:hover:scale-100',
        className,
      )}
      {...props}
    >
      <motion.span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit]"
        style={{ filter: 'blur(3px)' }}
        animate={{ background: MOVING_MAP[dir] }}
        transition={{ ease: 'linear', duration }}
      />
      <span
        className={cn(
          'relative z-10 inline-flex w-full items-center justify-center gap-2 rounded-[8.5px] bg-accent px-4 py-2 text-sm font-semibold text-accent-ink',
          innerClassName,
        )}
      >
        {children}
      </span>
    </button>
  );
}
