import { useEffect, useState } from 'react';
import { animate } from 'framer-motion';

interface NumberTickerProps {
  valueMinor: number;
  formatter: (minor: number) => string;
  hideAmounts?: boolean;
  prefix?: string;
  className?: string;
}

/** Smooth animated tabular-figure counter respecting Tallyo privacy mode. */
export function NumberTicker({
  valueMinor,
  formatter,
  hideAmounts = false,
  prefix = '',
  className = '',
}: NumberTickerProps) {
  const [display, setDisplay] = useState(valueMinor);

  useEffect(() => {
    const controls = animate(display, valueMinor, {
      duration: 0.45,
      ease: 'easeOut',
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valueMinor]);

  if (hideAmounts) {
    return (
      <span className={`privacy-blur inline-block ${className}`} aria-label="Hidden amount">
        {prefix}₹88,888
      </span>
    );
  }

  return (
    <span className={`num privacy-clear inline-block ${className}`}>
      {prefix}
      {formatter(display)}
    </span>
  );
}
