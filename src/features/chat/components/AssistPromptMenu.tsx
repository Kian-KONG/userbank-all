import { useEffect, useRef, useState } from 'react';
import { AssistPromptItem } from './AssistPromptItem';
import { AssistPromptTrigger } from './AssistPromptTrigger';

const ASSIST_PROMPTS = [
  'Ask user about real experience',
  'Try to prompt with more context',
  'Contact BMC/UX for real user testing',
] as const;

/** top-left top-right bottom-right bottom-left */
const ASSIST_PROMPT_BORDER_RADII = [
  '32px 32px 6px 32px',
  '32px 6px 6px 32px',
  '32px 6px 6px 32px',
] as const;

interface Props {
  disabled?: boolean;
  messageCount: number;
  onSelect: (prompt: string) => void;
}

export function AssistPromptMenu({ disabled = false, messageCount, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
  }, [messageCount]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const handleSelect = (prompt: string) => {
    if (disabled) return;
    setOpen(false);
    onSelect(prompt);
  };

  return (
    <div className="relative z-50 shrink-0 bg-background px-4 lg:px-8 pt-2">
      <div ref={containerRef} className="relative flex justify-end">
        {open && (
          <div className="absolute bottom-full right-0 z-50 mb-2 flex flex-col items-end gap-1">
            {ASSIST_PROMPTS.map((prompt, index) => (
              <AssistPromptItem
                key={prompt}
                label={prompt}
                borderRadius={ASSIST_PROMPT_BORDER_RADII[index]}
                disabled={disabled}
                onClick={() => handleSelect(prompt)}
              />
            ))}
          </div>
        )}
        <AssistPromptTrigger
          expanded={open}
          disabled={disabled}
          onClick={() => setOpen((value) => !value)}
        />
      </div>
    </div>
  );
}
