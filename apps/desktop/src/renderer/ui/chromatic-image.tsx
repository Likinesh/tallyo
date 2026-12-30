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

/** Built-in offline luxury geometric ledger artwork so ChromaticImage works under strict CSP with zero network calls. */
function VaultArtworkSvg({ tone }: { tone: 'base' | 'red' | 'cyan' }) {
  const strokeMain =
    tone === 'red' ? '#fb7185' : tone === 'cyan' ? '#38bdf8' : 'var(--accent, #e5c07b)';
  const strokeSoft =
    tone === 'red' ? '#f43f5e' : tone === 'cyan' ? '#34d399' : 'var(--positive, #34d399)';
  const opacity = tone === 'base' ? 1 : 0.72;

  return (
    <svg
      viewBox="0 0 600 380"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="h-full w-full select-none"
      style={{ opacity }}
      aria-hidden="true"
    >
      {tone === 'base' ? (
        <defs>
          <radialGradient id="tallyo-chrom-glow" cx="50%" cy="38%" r="60%">
            <stop offset="0%" stopColor="var(--accent, #e5c07b)" stopOpacity="0.28" />
            <stop offset="52%" stopColor="var(--positive, #34d399)" stopOpacity="0.09" />
            <stop offset="100%" stopColor="transparent" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="tallyo-chrom-curve" x1="40" y1="300" x2="560" y2="95" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--positive, #34d399)" />
            <stop offset="55%" stopColor="var(--accent, #e5c07b)" />
            <stop offset="100%" stopColor="#f3dfb3" />
          </linearGradient>
          <linearGradient id="tallyo-chrom-area" x1="300" y1="100" x2="300" y2="330" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--accent, #e5c07b)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="var(--accent, #e5c07b)" stopOpacity="0" />
          </linearGradient>
        </defs>
      ) : null}

      {tone === 'base' ? (
        <>
          <rect width="600" height="380" rx="22" fill="var(--bg-raised, #12171f)" />
          <rect width="600" height="380" rx="22" fill="url(#tallyo-chrom-glow)" />
        </>
      ) : null}

      {/* Architectural coordinate grid */}
      <g stroke={strokeMain} strokeOpacity="0.14" strokeWidth="1">
        <path d="M0 95H600M0 190H600M0 285H600" />
        <path d="M120 0V380M240 0V380M360 0V380M480 0V380" />
      </g>

      {/* Vault orbital rings */}
      <circle cx="300" cy="175" r="118" stroke={strokeMain} strokeOpacity="0.22" strokeWidth="1.2" strokeDasharray="6 8" />
      <circle cx="300" cy="175" r="82" stroke={strokeSoft} strokeOpacity="0.28" strokeWidth="1.5" />

      {/* Glass ledger card silhouette */}
      <rect
        x="72"
        y="66"
        width="456"
        height="248"
        rx="22"
        fill={tone === 'base' ? 'var(--bg-surface, #11161c)' : 'none'}
        fillOpacity="0.62"
        stroke={strokeMain}
        strokeOpacity="0.45"
        strokeWidth="1.4"
      />

      {/* Minimal card header bars */}
      <circle cx="110" cy="102" r="7" fill={strokeMain} fillOpacity="0.85" />
      <rect x="128" y="96" width="96" height="12" rx="6" fill={strokeMain} fillOpacity="0.34" />
      <rect x="416" y="94" width="76" height="16" rx="8" fill={strokeSoft} fillOpacity="0.24" stroke={strokeSoft} strokeOpacity="0.5" />

      {/* Abstract cashflow curve & fill */}
      {tone === 'base' ? (
        <path
          d="M104 268 C172 252, 206 218, 258 228 C312 238, 344 152, 404 166 C444 176, 466 132, 496 124 L496 286 L104 286 Z"
          fill="url(#tallyo-chrom-area)"
        />
      ) : null}
      <path
        d="M104 268 C172 252, 206 218, 258 228 C312 238, 344 152, 404 166 C444 176, 466 132, 496 124"
        stroke={tone === 'base' ? 'url(#tallyo-chrom-curve)' : strokeMain}
        strokeWidth="3.5"
        strokeLinecap="round"
        fill="none"
      />

      {/* Data nodes */}
      {[
        [104, 268],
        [258, 228],
        [404, 166],
        [496, 124],
      ].map(([cx, cy], i) => (
        <g key={i}>
          <circle cx={cx} cy={cy} r="7" fill={strokeMain} fillOpacity="0.2" />
          <circle cx={cx} cy={cy} r="3.5" fill={strokeMain} />
        </g>
      ))}

      {/* Vault shield monogram */}
      <g transform="translate(270 112)">
        <path
          d="M30 0L56 12V34C56 50 44 62 30 68C16 62 4 50 4 34V12L30 0Z"
          fill={tone === 'base' ? 'var(--bg-base, #0a0d10)' : 'none'}
          fillOpacity="0.72"
          stroke={strokeMain}
          strokeWidth="1.8"
        />
        <path
          d="M21 34L27.5 40.5L40 27"
          stroke={strokeSoft}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {/* Bottom KPI bar hints */}
      <rect x="104" y="290" width="90" height="8" rx="4" fill={strokeMain} fillOpacity="0.28" />
      <rect x="210" y="290" width="66" height="8" rx="4" fill={strokeSoft} fillOpacity="0.32" />
      <rect x="424" y="290" width="72" height="8" rx="4" fill={strokeMain} fillOpacity="0.2" />
    </svg>
  );
}

/**
 * Aceternity-inspired Chromatic Image component with cursor-reactive RGB channel
 * separation (chromatic aberration), specular sheen, and subtle 3D perspective tilt.
 * Runs fully offline with GPU-composited motion transforms and zero external assets.
 */
export function ChromaticImage({
  className,
  src,
  alt = 'Tallyo encrypted finance vault',
  caption,
  badge,
}: ChromaticImageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const hovered = useMotionValue(0);

  const springX = useSpring(pointerX, { stiffness: 220, damping: 22 });
  const springY = useSpring(pointerY, { stiffness: 220, damping: 22 });
  const springHover = useSpring(hovered, { stiffness: 180, damping: 24 });

  const rotateY = useTransform(springX, [-1, 1], [-8, 8]);
  const rotateX = useTransform(springY, [-1, 1], [7, -7]);

  // Opposite RGB channel offsets intensify on hover and follow pointer direction
  const redX = useTransform([springX, springHover], ([x, h]) => (x as number) * 9 * (h as number) + 3.5 * (h as number));
  const redY = useTransform([springY, springHover], ([y, h]) => (y as number) * 6 * (h as number) - 1.5 * (h as number));
  const cyanX = useTransform([springX, springHover], ([x, h]) => (x as number) * -9 * (h as number) - 3.5 * (h as number));
  const cyanY = useTransform([springY, springHover], ([y, h]) => (y as number) * -6 * (h as number) + 1.5 * (h as number));
  const layerOpacity = useTransform(springHover, [0, 1], [0.22, 0.78]);

  const sheenX = useTransform(springX, [-1, 1], ['15%', '85%']);
  const sheenY = useTransform(springY, [-1, 1], ['15%', '85%']);
  const sheenBg = useTransform(
    [sheenX, sheenY],
    ([x, y]) => `radial-gradient(320px circle at ${x} ${y}, rgb(255 255 255 / 0.16), transparent 60%)`,
  );

  const handleMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    pointerX.set(nx);
    pointerY.set(ny);
  };

  const handleEnter = () => hovered.set(1);
  const handleLeave = () => {
    hovered.set(0);
    pointerX.set(0);
    pointerY.set(0);
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMove}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      className={cn('group relative [perspective:1100px]', className)}
    >
      <motion.div
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
        className="relative overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl"
      >
        <div className="relative aspect-[600/380] w-full overflow-hidden">
          {src ? (
            <>
              <motion.img
                src={src}
                alt=""
                aria-hidden="true"
                style={{ x: redX, y: redY, opacity: layerOpacity }}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover mix-blend-screen [filter:sepia(1)_hue-rotate(-45deg)_saturate(3)]"
              />
              <motion.img
                src={src}
                alt=""
                aria-hidden="true"
                style={{ x: cyanX, y: cyanY, opacity: layerOpacity }}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover mix-blend-screen [filter:sepia(1)_hue-rotate(150deg)_saturate(3)]"
              />
              <img src={src} alt={alt} className="relative h-full w-full object-cover" />
            </>
          ) : (
            <>
              <motion.div
                style={{ x: redX, y: redY, opacity: layerOpacity }}
                className="pointer-events-none absolute inset-0 mix-blend-screen"
              >
                <VaultArtworkSvg tone="red" />
              </motion.div>
              <motion.div
                style={{ x: cyanX, y: cyanY, opacity: layerOpacity }}
                className="pointer-events-none absolute inset-0 mix-blend-screen"
              >
                <VaultArtworkSvg tone="cyan" />
              </motion.div>
              <div className="relative h-full w-full">
                <VaultArtworkSvg tone="base" />
              </div>
            </>
          )}

          {/* Cursor-following optical sheen */}
          <motion.div
            style={{ background: sheenBg }}
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          />

          {/* Subtle scanline texture */}
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.06]"
            style={{
              backgroundImage:
                'repeating-linear-gradient(0deg, transparent, transparent 2px, currentColor 2px, currentColor 3px)',
            }}
          />

          {badge ? (
            <div className="pointer-events-none absolute left-4 top-4 rounded-full border border-accent/35 bg-base/75 px-3 py-1 text-[11px] font-semibold tracking-wide text-accent-text backdrop-blur-md">
              {badge}
            </div>
          ) : null}

          {caption ? (
            <div className="pointer-events-none absolute inset-x-4 bottom-4 flex items-center justify-between rounded-2xl border border-line/70 bg-base/70 px-4 py-2.5 text-xs text-ink-2 backdrop-blur-md">
              <span>{caption}</span>
              <span className="h-2 w-2 rounded-full bg-positive shadow-[0_0_10px_var(--positive)]" />
            </div>
          ) : null}
        </div>
      </motion.div>
    </div>
  );
}
