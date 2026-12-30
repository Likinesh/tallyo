import { useEffect } from 'react';
import { motion, stagger, useAnimate } from 'framer-motion';
import { cn } from './cn.js';

interface TextGenerateEffectProps {
  words: string;
  className?: string;
  /** Words matching these lowercase tokens (stripped of punctuation) render in the accent gold color. */
  highlightWords?: string[];
  filter?: boolean;
  duration?: number;
  staggerDelay?: number;
}

/**
 * Aceternity UI Text Generate Effect — staggered blur-to-sharp word reveal
 * for hero headlines and onboarding copy.
 */
export function TextGenerateEffect({
  words,
  className,
  highlightWords = [],
  filter = true,
  duration = 0.5,
  staggerDelay = 0.08,
}: TextGenerateEffectProps) {
  const [scope, animate] = useAnimate();
  const wordsArray = words.trim().split(/\s+/).filter(Boolean);
  const highlightSet = new Set(highlightWords.map((w) => w.toLowerCase()));

  useEffect(() => {
    if (!scope.current) return;
    void animate(
      'span[data-word]',
      {
        opacity: 1,
        y: 0,
        filter: filter ? 'blur(0px)' : 'none',
      },
      {
        duration,
        delay: stagger(staggerDelay),
        ease: [0.22, 1, 0.36, 1],
      },
    );
  }, [animate, duration, filter, scope, staggerDelay, words]);

  return (
    <div className={cn('font-display font-semibold tracking-tight', className)}>
      <motion.div ref={scope} className="inline">
        {wordsArray.map((word, idx) => {
          const normalized = word.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
          const isHighlighted = highlightSet.has(normalized);
          return (
            <motion.span
              key={`${word}-${idx}`}
              data-word="true"
              className={cn(
                'inline-block opacity-0',
                isHighlighted ? 'text-accent-text' : 'text-ink',
              )}
              initial={{
                opacity: 0,
                y: 8,
                filter: filter ? 'blur(10px)' : 'none',
              }}
            >
              {word}
              {idx < wordsArray.length - 1 ? '\u00A0' : ''}
            </motion.span>
          );
        })}
      </motion.div>
    </div>
  );
}
