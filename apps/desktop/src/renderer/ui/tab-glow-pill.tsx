import { motion } from 'framer-motion';

interface TabGlowPillProps {
  layoutId: string;
  className?: string;
}

/** Shared-layout animated highlight pill for navigation and sub-tabs. */
export function TabGlowPill({ layoutId, className = '' }: TabGlowPillProps) {
  return (
    <motion.span
      layoutId={layoutId}
      aria-hidden="true"
      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
      className={`pointer-events-none absolute inset-0 rounded-[inherit] ${className}`}
    />
  );
}
