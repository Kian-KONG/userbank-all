import { useEffect, useState } from 'react';

const PHRASES = ['Thinking...', '思考中...', 'Am Überlegen...'] as const;
const INTERVAL_MS = 1600;
const FADE_MS = 220;

export function ThinkingLabel() {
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

  return (
    <span className="inline-flex items-center gap-1.5 text-xs" aria-live="polite">
      <span className="thinking-square h-3.5 w-3.5 shrink-0 rounded-[3px]" />
      <span
        className="thinking-phrase"
        style={{ opacity: visible ? 1 : 0, transition: `opacity ${FADE_MS}ms ease` }}
      >
        {PHRASES[index]}
      </span>
    </span>
  );
}
