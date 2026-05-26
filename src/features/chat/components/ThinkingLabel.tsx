import { useEffect, useState } from 'react';

const WORDS = ['Thinking', '思考中', 'Denken'];

export function ThinkingLabel() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setIndex(i => (i + 1) % WORDS.length), 1500);
    return () => clearInterval(timer);
  }, []);

  return (
    <span className="text-xs text-muted-foreground/50">
      {WORDS[index]}
    </span>
  );
}
