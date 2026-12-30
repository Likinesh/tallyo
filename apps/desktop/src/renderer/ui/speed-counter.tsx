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
const CELL_EM = 1.2;

function SpeedDigit({ digit, index, className }: { digit: number; index: number; className?: string }) {
  return (
    <span
      className={cn('relative inline-block w-[0.58em] overflow-hidden align-middle', className)}
      style={{
        height: `${CELL_EM}em`,
        maskImage:
          'linear-gradient(to bottom, transparent 0%, black 8%, black 92%, transparent 100%)',
        WebkitMaskImage:
          'linear-gradient(to bottom, transparent 0%, black 8%, black 92%, transparent 100%)',
      }}
      aria-hidden="true"
    >
      <motion.span
        className="absolute inset-x-0 top-0 flex flex-col will-change-transform"
        style={{ height: `${DIGITS.length * CELL_EM}em` }}
        initial={false}
        animate={{ y: `${-digit * 10}%` }}
        transition={{
          type: 'spring',
          stiffness: 260,
          damping: 26,
          mass: 0.8,
          delay: Math.min(index * 0.018, 0.14),
        }}
      >
        {DIGITS.map((d) => (
          <span
            key={d}
            className="flex w-full shrink-0 items-center justify-center leading-none"
            style={{ height: `${CELL_EM}em` }}
          >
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
      className={cn('num privacy-clear inline-flex max-w-full items-center whitespace-nowrap', className)}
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
            className="inline-flex items-center leading-none"
            style={{ height: `${CELL_EM}em` }}
            aria-hidden="true"
          >
            {char}
          </span>
        );
      })}
    </span>
  );
}
