import { cn } from './cn.js';

interface SpotlightBeamProps {
  className?: string;
}

/** Quiet Aceternity Spotlight ambient beam in warm champagne gold (offline SVG, CSP-safe). */
export function SpotlightBeam({ className }: SpotlightBeamProps) {
  return (
    <svg
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute -top-36 -left-24 z-0 h-[120%] w-[90%] opacity-60',
        className,
      )}
      viewBox="0 0 1800 1200"
      fill="none"
    >
      <g filter="url(#tallyo-warm-spotlight)">
        <ellipse
          cx="520"
          cy="220"
          rx="580"
          ry="160"
          transform="rotate(-18 520 220)"
          fill="var(--accent)"
          fillOpacity="0.11"
        />
      </g>
      <defs>
        <filter
          id="tallyo-warm-spotlight"
          x="-200"
          y="-200"
          width="1800"
          height="1100"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feFlood floodOpacity="0" result="BackgroundImageFix" />
          <feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape" />
          <feGaussianBlur stdDeviation="110" result="blur" />
        </filter>
      </defs>
    </svg>
  );
}
