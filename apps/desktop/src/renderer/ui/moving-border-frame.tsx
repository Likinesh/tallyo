import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { cn } from './cn.js';

/** Aceternity UI MovingBorder ambient perimeter trace for hero cards. */
export function MovingBorderFrame({
  children,
  className,
  innerClassName,
}: {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
}) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-[14px] p-[1.5px] bg-line-subtle/60',
        className,
      )}
    >
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-[100%]"
        style={{
          background:
            'conic-gradient(from 0deg, transparent 0deg, transparent 290deg, var(--accent) 330deg, var(--positive) 350deg, transparent 360deg)',
        }}
        animate={{ rotate: 360 }}
        transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
      />
      <div
        className={cn(
          'relative z-10 h-full w-full rounded-[12.5px] bg-surface p-6',
          innerClassName,
        )}
      >
        {children}
      </div>
    </div>
  );
}
