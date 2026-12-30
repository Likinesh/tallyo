import { useRef, type MouseEvent } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { cn } from './cn.js';

interface ChromaticImageProps {
  className?: string;
  /** Optional custom local image URL (data URI or bundled asset). Never pass remote URLs under strict CSP. */
  src?: string;
  alt?: string;
  caption?: string;
  badge?: string;
}

/**
 * Refined offline Obsidian & Gold dashboard preview rendered as crisp SVG so
 * ChromaticImage works under strict CSP with zero network calls or scanline clutter.
 */
function VaultPreviewSvg({ tone }: { tone: 'base' | 'red' | 'cyan' }) {
  const accent =
    tone === 'red' ? '#fb7185' : tone === 'cyan' ? '#38bdf8' : 'var(--accent, #e5c07b)';
  const emerald =
    tone === 'red' ? '#f43f5e' : tone === 'cyan' ? '#2dd4bf' : 'var(--positive, #34d399)';
  const isSplit = tone !== 'base';

  return (
    <svg
      viewBox="0 0 640 360"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="h-full w-full select-none"
      aria-hidden="true"
    >
      {!isSplit ? (
        <defs>
          <linearGradient id="tvp-bg" x1="0" y1="0" x2="640" y2="360" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--bg-raised, #141a22)" />
            <stop offset="100%" stopColor="var(--bg-base, #0b0f14)" />
          </linearGradient>
          <radialGradient id="tvp-glow-gold" cx="76%" cy="22%" r="55%">
            <stop offset="0%" stopColor="var(--accent, #e5c07b)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="transparent" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="tvp-glow-green" cx="18%" cy="82%" r="50%">
            <stop offset="0%" stopColor="var(--positive, #34d399)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="transparent" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="tvp-line" x1="48" y1="240" x2="592" y2="115" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--positive, #34d399)" />
            <stop offset="52%" stopColor="var(--accent, #e5c07b)" />
            <stop offset="100%" stopColor="#f6e5be" />
          </linearGradient>
          <linearGradient id="tvp-area" x1="320" y1="115" x2="320" y2="275" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--accent, #e5c07b)" stopOpacity="0.26" />
            <stop offset="65%" stopColor="var(--positive, #34d399)" stopOpacity="0.06" />
            <stop offset="100%" stopColor="transparent" stopOpacity="0" />
          </linearGradient>
        </defs>
      ) : null}

      {/* Card backdrop */}
      {!isSplit ? (
        <>
          <rect width="640" height="360" fill="url(#tvp-bg)" />
          <rect width="640" height="360" fill="url(#tvp-glow-gold)" />
          <rect width="640" height="360" fill="url(#tvp-glow-green)" />
        </>
      ) : null}

      {/* Subtle architectural grid lines */}
      <g stroke={accent} strokeOpacity={isSplit ? '0.2' : '0.07'} strokeWidth="1">
        <path d="M40 120H600M40 180H600M40 240H600" strokeDasharray="3 6" />
      </g>

      {/* Top metric row */}
      {!isSplit ? (
        <>
          <text
            x="40"
            y="48"
            fill="var(--text-muted, #7f8b9c)"
            fontSize="11"
            fontWeight="600"
            letterSpacing="1.2"
          >
            SAFE TO SPEND TODAY
          </text>
          <text
            x="40"
            y="84"
            fill="var(--text, #f3f5f8)"
            fontSize="32"
            fontWeight="700"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            ₹18,450
          </text>
        </>
      ) : (
        <rect x="40" y="60" width="136" height="24" rx="6" fill={accent} fillOpacity="0.28" />
      )}

      {/* Savings delta badge */}
      <rect
        x="484"
        y="40"
        width="116"
        height="30"
        rx="15"
        fill={emerald}
        fillOpacity="0.14"
        stroke={emerald}
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      {!isSplit ? (
        <text
          x="542"
          y="59"
          textAnchor="middle"
          fill="var(--positive, #34d399)"
          fontSize="12"
          fontWeight="600"
        >
          +18.4% saved
        </text>
      ) : null}

      {/* Secondary faint baseline curve */}
      <path
        d="M40 246 C125 236, 178 214, 260 226 C340 238, 412 198, 495 188 C538 183, 570 172, 600 166"
        stroke={emerald}
        strokeOpacity={isSplit ? '0.35' : '0.3'}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeDasharray="4 6"
        fill="none"
      />

      {/* Primary smooth cashflow area & line */}
      {!isSplit ? (
        <path
          d="M40 238 C115 224, 168 188, 248 198 C326 208, 378 134, 456 142 C518 148, 558 112, 600 102 L600 268 L40 268 Z"
          fill="url(#tvp-area)"
        />
      ) : null}
      <path
        d="M40 238 C115 224, 168 188, 248 198 C326 208, 378 134, 456 142 C518 148, 558 112, 600 102"
        stroke={isSplit ? accent : 'url(#tvp-line)'}
        strokeWidth={isSplit ? '3' : '3.5'}
        strokeLinecap="round"
        fill="none"
      />

      {/* Highlighted milestones */}
      {[
        [40, 238],
        [248, 198],
        [456, 142],
        [600, 102],
      ].map(([cx, cy], idx) => (
        <g key={idx}>
          <circle cx={cx} cy={cy} r={idx === 3 ? '9' : '6'} fill={accent} fillOpacity="0.22" />
          <circle cx={cx} cy={cy} r={idx === 3 ? '4' : '3'} fill={accent} />
        </g>
      ))}

      {/* Bottom mini allocation cards */}
      {[
        { x: 40, label: 'LIVING', pct: '54%', w: 94, color: accent },
        { x: 234, label: 'SAVINGS', pct: '28%', w: 68, color: emerald },
        { x: 428, label: 'INVEST', pct: '18%', w: 50, color: '#60a5fa' },
      ].map((item) => (
        <g key={item.label}>
          <rect
            x={item.x}
            y="282"
            width="172"
            height="48"
            rx="10"
            fill={isSplit ? 'none' : 'var(--bg-surface, #11161c)'}
            fillOpacity="0.82"
            stroke={accent}
            strokeOpacity={isSplit ? '0.28' : '0.16'}
            strokeWidth="1"
          />
          {!isSplit ? (
            <>
              <text
                x={item.x + 14}
                y="302"
                fill="var(--text-muted, #7f8b9c)"
                fontSize="10"
                fontWeight="600"
                letterSpacing="0.8"
              >
                {item.label}
              </text>
              <text
                x={item.x + 158}
                y="302"
                textAnchor="end"
                fill="var(--text, #f3f5f8)"
                fontSize="11"
                fontWeight="600"
              >
                {item.pct}
              </text>
            </>
          ) : null}
          <rect x={item.x + 14} y="313" width="144" height="5" rx="2.5" fill="var(--bg-hover, #1f2835)" fillOpacity={isSplit ? '0' : '1'} />
          <rect x={item.x + 14} y="313" width={item.w} height="5" rx="2.5" fill={item.color} fillOpacity={isSplit ? '0.65' : '0.9'} />
        </g>
      ))}
    </svg>
  );
}

/**
 * Aceternity-inspired Chromatic Image component with cursor-reactive RGB channel
 * separation (chromatic aberration), soft optical sheen, and subtle 3D tilt.
 * Runs fully offline with GPU-composited motion transforms and zero external assets.
 */
export function ChromaticImage({
  className,
  src,
  alt = 'Tallyo encrypted finance vault preview',
  caption,
  badge,
}: ChromaticImageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const hovered = useMotionValue(0);

  const springX = useSpring(pointerX, { stiffness: 200, damping: 24 });
  const springY = useSpring(pointerY, { stiffness: 200, damping: 24 });
  const springHover = useSpring(hovered, { stiffness: 180, damping: 24 });

  const rotateY = useTransform(springX, [-1, 1], [-5.5, 5.5]);
  const rotateX = useTransform(springY, [-1, 1], [4.5, -4.5]);

  const redX = useTransform([springX, springHover], ([x, h]) => (x as number) * 7 * (h as number) + 2.5 * (h as number));
  const redY = useTransform([springY, springHover], ([y, h]) => (y as number) * 4 * (h as number) - 1 * (h as number));
  const cyanX = useTransform([springX, springHover], ([x, h]) => (x as number) * -7 * (h as number) - 2.5 * (h as number));
  const cyanY = useTransform([springY, springHover], ([y, h]) => (y as number) * -4 * (h as number) + 1 * (h as number));
  const splitOpacity = useTransform(springHover, [0, 1], [0, 0.62]);

  const sheenX = useTransform(springX, [-1, 1], ['10%', '90%']);
  const sheenY = useTransform(springY, [-1, 1], ['10%', '90%']);
  const sheenBg = useTransform(
    [sheenX, sheenY],
    ([x, y]) => `radial-gradient(280px circle at ${x} ${y}, rgb(255 255 255 / 0.12), transparent 62%)`,
  );

  const handleMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    pointerX.set(((e.clientX - rect.left) / rect.width) * 2 - 1);
    pointerY.set(((e.clientY - rect.top) / rect.height) * 2 - 1);
  };

  const handleLeave = () => {
    hovered.set(0);
    pointerX.set(0);
    pointerY.set(0);
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMove}
      onMouseEnter={() => hovered.set(1)}
      onMouseLeave={handleLeave}
      className={cn('group relative [perspective:1200px]', className)}
    >
      <motion.div
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
        className="relative overflow-hidden rounded-2xl border border-line/80 bg-surface shadow-[0_24px_60px_-20px_rgba(0,0,0,0.75)]"
      >
        <div className="relative aspect-[16/9] w-full overflow-hidden">
          {src ? (
            <>
              <motion.img
                src={src}
                alt=""
                aria-hidden="true"
                style={{ x: redX, y: redY, opacity: splitOpacity }}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover mix-blend-screen [filter:sepia(1)_hue-rotate(-45deg)_saturate(3)]"
              />
              <motion.img
                src={src}
                alt=""
                aria-hidden="true"
                style={{ x: cyanX, y: cyanY, opacity: splitOpacity }}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover mix-blend-screen [filter:sepia(1)_hue-rotate(150deg)_saturate(3)]"
              />
              <img src={src} alt={alt} className="relative h-full w-full object-cover" />
            </>
          ) : (
            <>
              <motion.div
                style={{ x: redX, y: redY, opacity: splitOpacity }}
                className="pointer-events-none absolute inset-0 mix-blend-screen"
              >
                <VaultPreviewSvg tone="red" />
              </motion.div>
              <motion.div
                style={{ x: cyanX, y: cyanY, opacity: splitOpacity }}
                className="pointer-events-none absolute inset-0 mix-blend-screen"
              >
                <VaultPreviewSvg tone="cyan" />
              </motion.div>
              <div className="relative h-full w-full">
                <VaultPreviewSvg tone="base" />
              </div>
            </>
          )}

          {/* Soft pointer-following optical sheen */}
          <motion.div
            style={{ background: sheenBg }}
            className="pointer-events-none absolute inset-0"
          />

          {badge ? (
            <div className="pointer-events-none absolute bottom-3 left-3 rounded-full border border-accent/35 bg-base/80 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-accent-text backdrop-blur-md">
              {badge}
            </div>
          ) : null}

          {caption ? (
            <div className="pointer-events-none absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-base/80 px-2.5 py-0.5 text-[10px] text-ink-2 backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-positive shadow-[0_0_8px_var(--positive)]" />
              <span>{caption}</span>
            </div>
          ) : null}
        </div>
      </motion.div>
    </div>
  );
}
