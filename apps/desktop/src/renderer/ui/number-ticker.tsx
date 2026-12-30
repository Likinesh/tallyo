import { SpeedCounter } from './speed-counter.js';

interface NumberTickerProps {
  valueMinor: number;
  formatter: (minor: number) => string;
  hideAmounts?: boolean;
  prefix?: string;
  className?: string;
}

/** Animated monetary amount readout powered by the Aceternity-inspired SpeedCounter drum interaction. */
export function NumberTicker({
  valueMinor,
  formatter,
  hideAmounts = false,
  prefix = '',
  className = '',
}: NumberTickerProps) {
  return (
    <SpeedCounter
      text={formatter(valueMinor)}
      hideAmounts={hideAmounts}
      prefix={prefix}
      className={className}
    />
  );
}
