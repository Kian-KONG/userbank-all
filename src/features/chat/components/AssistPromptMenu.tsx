import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type InterviewStyle } from '@/lib/interview-style';
import { AssistPromptItem } from './AssistPromptItem';
import { AssistPromptTrigger } from './AssistPromptTrigger';
import { BmcUxContactModal } from './BmcUxContactModal';

const ASSIST_PROMPTS = [
  { label: 'Ask user about real experience', action: 'display' as const },
  { label: 'Try to prompt with more context', action: 'display' as const },
  { label: 'Contact BMC/UX for real user testing', action: 'contact' as const },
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
  conversationId: string | null;
  interviewStyle?: InterviewStyle;
}

export function AssistPromptMenu({ disabled = false, messageCount, conversationId, interviewStyle }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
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

  const handleContactClick = () => {
    if (disabled) return;
    setOpen(false);
    setContactModalOpen(true);
  };

  const handleContactSent = () => {
    setEmailSent(true);
    window.setTimeout(() => setEmailSent(false), 3000);
  };

  return (
    <>
      <div className="relative z-50 shrink-0 bg-background px-4 lg:px-8 pt-2">
        <div ref={containerRef} className="relative flex justify-end">
          {open && (
            <div className="absolute bottom-full right-0 z-50 mb-2 flex flex-col items-end gap-1">
              {ASSIST_PROMPTS.map((prompt, index) => (
                <AssistPromptItem
                  key={prompt.label}
                  label={prompt.label}
                  borderRadius={ASSIST_PROMPT_BORDER_RADII[index]}
                  disabled={disabled}
                  onClick={prompt.action === 'contact' ? handleContactClick : undefined}
                />
              ))}
            </div>
          )}
          <AssistPromptTrigger
            expanded={open}
            disabled={disabled}
            onClick={() => setOpen((value) => !value)}
          />
          {emailSent && (
            <p className="absolute right-0 top-full mt-1 text-xs text-primary whitespace-nowrap">
              {t('chat.assistEmail.sent')}
            </p>
          )}
        </div>
      </div>

      <BmcUxContactModal
        open={contactModalOpen}
        conversationId={conversationId}
        disabled={disabled}
        interviewStyle={interviewStyle}
        onClose={() => setContactModalOpen(false)}
        onSent={handleContactSent}
      />
    </>
  );
}
