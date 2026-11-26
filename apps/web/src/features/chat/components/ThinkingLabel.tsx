import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

const PHRASES = ['Thinking...', '思考中...', 'Am Überlegen...'] as const;
const INTERVAL_MS = 1600;
const FADE_MS = 220;

export type ThinkingVariant = 'wait' | 'active';

interface Props {
  variant: ThinkingVariant;
  compressing?: boolean;
}

export function ThinkingLabel({ variant, compressing = false }: Props) {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    let fadeTimer = 0;
    const interval = window.setInterval(() => {
      setVisible(false);
      fadeTimer = window.setTimeout(() => {
        setIndex((current) => (current + 1) % PHRASES.length);
        setVisible(true);
      }, FADE_MS);
    }, INTERVAL_MS);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(fadeTimer);
    };
  }, []);

  const isWait = variant === 'wait' && !compressing;

  return (
    <span
      className={cn(
        'thinking-label inline-flex items-center',
        isWait && 'thinking-label--wait',
        compressing && 'thinking-label--shrink',
        variant === 'active' && !compressing && 'thinking-label--active',
      )}
      aria-live="polite"
    >
      <span
        className={cn(
          'thinking-label-text',
          isWait && 'thinking-phrase thinking-phrase--prominent',
        )}
        style={{ opacity: visible ? 1 : 0, transition: `opacity ${FADE_MS}ms ease` }}
      >
        {PHRASES[index]}
      </span>
    </span>
  );
}
