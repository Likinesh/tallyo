import { memo } from 'react';
import { motion } from 'framer-motion';
import { cn } from './cn.js';

const BEAM_PATHS = [
  'M-380 -189C-380 -189 -312 216 152 343C616 470 684 875 684 875',
  'M-260 -240C-260 -240 -180 175 280 300C740 425 820 840 820 840',
  'M-120 -295C-120 -295 -30 120 420 235C870 350 950 780 950 780',
  'M30 -350C30 -350 130 65 565 170C1000 275 1090 715 1090 715',
  'M180 -400C180 -400 280 10 680 110C1080 210 1190 650 1190 650',
];

/** Gentle Aceternity BackgroundBeams for the Tallyo Lock Screen vault (offline SVG). */
export const BackgroundBeams = memo(function BackgroundBeams({ className }: { className?: string }) {
  return (
    <div className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)} aria-hidden="true">
      <svg className="h-full w-full" viewBox="0 0 696 316" fill="none" preserveAspectRatio="xMidYMid slice">
        {BEAM_PATHS.map((d, i) => (
          <path key={`base-${i}`} d={d} stroke="var(--accent)" strokeOpacity="0.08" strokeWidth="0.7" />
        ))}
        {BEAM_PATHS.map((d, i) => (
          <path key={`glow-${i}`} d={d} stroke={`url(#tallyo-beam-${i})`} strokeOpacity="0.55" strokeWidth="1" />
        ))}
        <defs>
          {BEAM_PATHS.map((_, i) => (
            <motion.linearGradient
              key={`grad-${i}`}
              id={`tallyo-beam-${i}`}
              gradientUnits="userSpaceOnUse"
              initial={{ x1: '0%', x2: '0%', y1: '0%', y2: '0%' }}
              animate={{
                x1: ['0%', '100%'],
                x2: ['0%', '95%'],
                y1: ['0%', '100%'],
                y2: ['0%', '92%'],
              }}
              transition={{
                duration: 8 + i * 2,
                ease: 'easeInOut',
                repeat: Infinity,
                repeatType: 'reverse',
                delay: i * 0.6,
              }}
            >
              <stop stopColor="var(--accent)" stopOpacity="0" />
              <stop offset="0.38" stopColor="var(--accent)" />
              <stop offset="0.68" stopColor="var(--positive)" />
              <stop offset="1" stopColor="var(--positive)" stopOpacity="0" />
            </motion.linearGradient>
          ))}
        </defs>
      </svg>
    </div>
  );
});
