import { useState, type HTMLAttributes, type ReactNode } from 'react';
import { motion, useMotionTemplate, useMotionValue } from 'framer-motion';
import { cn } from './cn.js';

interface CardSpotlightProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  radius?: number;
  glowColor?: string;
}

/** Aceternity-inspired warm champagne-gold CardSpotlight tuned for Mocha & Latte themes. */
export function CardSpotlight({
  children,
  className,
  radius = 240,
  glowColor = 'color-mix(in srgb, var(--accent) 16%, transparent)',
  onMouseMove,
  onMouseEnter,
  onMouseLeave,
  ...props
}: CardSpotlightProps) {
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const [hovering, setHovering] = useState(false);

  const background = useMotionTemplate`radial-gradient(${radius}px circle at ${mouseX}px ${mouseY}px, ${glowColor}, transparent 76%)`;

  return (
    <div
      className={cn(
        'card relative overflow-hidden transition-[border-color,transform] duration-200 hover:-translate-y-[1px] hover:border-accent/45',
        className,
      )}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        mouseX.set(e.clientX - rect.left);
        mouseY.set(e.clientY - rect.top);
        onMouseMove?.(e);
      }}
      onMouseEnter={(e) => {
        setHovering(true);
        onMouseEnter?.(e);
      }}
      onMouseLeave={(e) => {
        setHovering(false);
        onMouseLeave?.(e);
      }}
      {...props}
    >
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px rounded-[inherit] transition-opacity duration-300"
        style={{ background, opacity: hovering ? 1 : 0 }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}
