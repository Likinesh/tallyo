import { motion } from 'framer-motion';
import { cn } from './cn.js';

interface SpeedCounterProps {
  /** Formatted string to render with rolling odometer digits (e.g. "₹1,24,500.00"). */
  text: string;
  hideAmounts?: boolean;
  prefix?: string;
  className?: string;
  digitClassName?: string;
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

function SpeedDigit({ digit, index, className }: { digit: number; index: number; className?: string }) {
  return (
    <span
      className={cn(
        'relative inline-flex h-[1.15em] w-[0.62em] overflow-hidden align-baseline leading-[1.15em]',
        className,
      )}
      style={{
        maskImage:
          'linear-gradient(to bottom, transparent 0%, black 16%, black 84%, transparent 100%)',
        WebkitMaskImage:
          'linear-gradient(to bottom, transparent 0%, black 16%, black 84%, transparent 100%)',
      }}
      aria-hidden="true"
    >
      <motion.span
        className="flex flex-col will-change-transform"
        initial={false}
        animate={{ y: `-${digit * 10}%` }}
        transition={{
          type: 'spring',
          stiffness: 260,
          damping: 26,
          mass: 0.8,
          delay: Math.min(index * 0.018, 0.14),
        }}
      >
        {DIGITS.map((d) => (
          <span key={d} className="flex h-[1.15em] items-center justify-center leading-[1.15em]">
            {d}
          </span>
        ))}
      </motion.span>
    </span>
  );
}

/**
 * Aceternity-inspired Speed Counter interaction for monetary amounts.
 * Animates each numeric digit inside a masked vertical speedometer drum
 * while preserving currency symbols, commas, decimals, and privacy mode.
 */
export function SpeedCounter({
  text,
  hideAmounts = false,
  prefix = '',
  className = '',
  digitClassName = '',
}: SpeedCounterProps) {
  const fullText = `${prefix}${text}`;

  if (hideAmounts) {
    return (
      <span className={cn('privacy-blur inline-block', className)} aria-label="Hidden amount">
        {prefix}₹88,888
      </span>
    );
  }

  let digitIndex = 0;

  return (
    <span
      className={cn('num privacy-clear inline-flex items-baseline whitespace-nowrap', className)}
      aria-label={fullText}
    >
      <span className="sr-only">{fullText}</span>
      {Array.from(fullText).map((char, idx) => {
        if (char >= '0' && char <= '9') {
          const currentDigitIndex = digitIndex;
          digitIndex += 1;
          return (
            <SpeedDigit
              key={`d-${fullText.length - idx}`}
              digit={Number(char)}
              index={currentDigitIndex}
              className={digitClassName}
            />
          );
        }
        return (
          <span
            key={`c-${fullText.length - idx}-${char}`}
            className="inline-block leading-[1.15em]"
            aria-hidden="true"
          >
            {char}
          </span>
        );
      })}
    </span>
  );
}
