import { useRef, type ReactNode } from 'react';
import { motion, useMotionValue, useSpring, useTransform, type MotionValue } from 'framer-motion';
import { cn } from './cn.js';

export interface DockItem {
  id: string;
  title: string;
  icon: ReactNode;
  active?: boolean;
  onClick: () => void;
}

function DockIcon({
  mouseX,
  item,
}: {
  mouseX: MotionValue<number>;
  item: DockItem;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const distance = useTransform(mouseX, (val) => {
    const bounds = ref.current?.getBoundingClientRect() ?? { x: 0, width: 0 };
    return val - bounds.x - bounds.width / 2;
  });
  const widthSync = useTransform(distance, [-120, 0, 120], [38, 52, 38]);
  const width = useSpring(widthSync, { mass: 0.12, stiffness: 210, damping: 16 });

  return (
    <motion.button
      ref={ref}
      type="button"
      title={item.title}
      aria-label={item.title}
      onClick={item.onClick}
      style={{ width, height: width }}
      className={cn(
        'group relative flex items-center justify-center rounded-xl border transition-colors cursor-pointer',
        item.active
          ? 'border-accent/60 bg-accent/20 text-accent-text shadow-sm'
          : 'border-line-subtle bg-raised/90 text-ink-2 hover:border-accent/40 hover:text-ink',
      )}
    >
      <span className="pointer-events-none absolute -top-9 whitespace-nowrap rounded-md border border-line bg-surface px-2 py-0.5 text-[10px] font-semibold text-ink opacity-0 shadow-pop transition-opacity group-hover:opacity-100">
        {item.title}
      </span>
      <span className="flex items-center justify-center">{item.icon}</span>
    </motion.button>
  );
}

/** Aceternity UI FloatingDock quick-action bar with spring magnification. */
export function FloatingDock({ items, className }: { items: readonly DockItem[]; className?: string }) {
  const mouseX = useMotionValue(Infinity);

  return (
    <div
      onMouseMove={(e) => mouseX.set(e.pageX)}
      onMouseLeave={() => mouseX.set(Infinity)}
      className={cn(
        'pointer-events-auto flex items-end gap-2 rounded-2xl border border-line bg-surface/90 px-3 py-2 shadow-pop backdrop-blur-xl',
        className,
      )}
    >
      {items.map((item) => (
        <DockIcon key={item.id} mouseX={mouseX} item={item} />
      ))}
    </div>
  );
}
