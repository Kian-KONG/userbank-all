import { useEffect, useId, useState } from 'react';
import { cn } from '@/lib/utils';
import { useInterviewTheme } from '@/hooks/useInterviewTheme';
import { type InterviewStyle } from '@/lib/interview-style';
import { CONTACT_MESSAGE_TEXTAREA_CLASS, type ContactFormErrorMessages } from '../contact-form';
import { useContactMessageForm } from '../useContactMessageForm';

export interface ContactEmailFormLabels {
  title?: string;
  description?: string;
  messageLabel: string;
  messagePlaceholder: string;
  send: string;
  sending: string;
  sent?: string;
  hint?: string;
  cancel?: string;
}

interface Props {
  labels: ContactEmailFormLabels;
  errorMessages: ContactFormErrorMessages;
  onSubmit: (message: string) => Promise<unknown>;
  onSuccess?: () => void;
  onCancel?: () => void;
  onSendingChange?: (sending: boolean) => void;
  disabled?: boolean;
  resetWhen?: unknown;
  showHeader?: boolean;
  footerAlign?: 'end' | 'between';
  className?: string;
  interviewStyle?: InterviewStyle;
}

export function ContactEmailForm({
  labels,
  errorMessages,
  onSubmit,
  onSuccess,
  onCancel,
  onSendingChange,
  disabled = false,
  resetWhen,
  showHeader = false,
  footerAlign = 'end',
  className,
  interviewStyle,
}: Props) {
  const formId = useId().replace(/:/g, '');
  const textareaId = `contact-email-message-${formId}`;
  const [sent, setSent] = useState(false);
  const accentTheme = useInterviewTheme(interviewStyle ?? 'interview_b2b');
  const accentColor = interviewStyle ? accentTheme.solid : undefined;
  const {
    message,
    setMessage,
    sending,
    error,
    canSubmit,
    reset,
    clearFeedback,
    submit,
  } = useContactMessageForm();

  useEffect(() => {
    reset();
    setSent(false);
  }, [reset, resetWhen]);

  useEffect(() => {
    onSendingChange?.(sending);
  }, [onSendingChange, sending]);

  const canSend = canSubmit && !disabled;

  const handleSubmit = async () => {
    if (!canSend) return;

    const didSend = await submit(onSubmit, errorMessages);
    if (!didSend) return;

    setSent(true);
    onSuccess?.();
  };

  const handleCancel = () => {
    if (sending) return;
    reset();
    setSent(false);
    onCancel?.();
  };

  return (
    <div className={className}>
      {showHeader && (labels.title || labels.description) && (
        <div className={cn(showHeader && 'mb-3')}>
          {labels.title && (
            <p className="text-sm font-medium text-foreground">{labels.title}</p>
          )}
          {labels.description && (
            <p className="mt-1 text-xs text-muted-foreground">{labels.description}</p>
          )}
        </div>
      )}

      <label
        htmlFor={textareaId}
        className={showHeader ? 'sr-only' : 'text-sm font-medium text-foreground'}
      >
        {labels.messageLabel}
      </label>
      <textarea
        id={textareaId}
        value={message}
        onChange={(event) => {
          setMessage(event.target.value);
          if (sent) setSent(false);
          clearFeedback();
        }}
        disabled={sending || disabled}
        rows={4}
        placeholder={labels.messagePlaceholder}
        className={cn(
          CONTACT_MESSAGE_TEXTAREA_CLASS,
          !showHeader && 'mt-2',
        )}
        required
      />

      {labels.hint && (
        <p className="mt-2 text-sm text-muted-foreground">{labels.hint}</p>
      )}

      <div
        className={cn(
          'mt-3 flex items-center gap-3',
          footerAlign === 'between' ? 'justify-between' : 'justify-end',
          onCancel && 'gap-2',
        )}
      >
        <div className="min-w-0 text-sm">
          {sent && labels.sent && (
            <p className="text-primary">{labels.sent}</p>
          )}
          {error && (
            <p className="text-destructive">{error}</p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {onCancel && labels.cancel && (
            <button
              type="button"
              onClick={handleCancel}
              disabled={sending}
              className="h-9 rounded-md px-4 text-sm text-muted-foreground hover:bg-sidebar-hover disabled:opacity-50"
            >
              {labels.cancel}
            </button>
          )}
          <button
            type="button"
            onClick={() => { void handleSubmit(); }}
            disabled={!canSend || sending}
            className="h-9 rounded-md px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            style={accentColor ? { backgroundColor: accentColor } : undefined}
          >
            {sending ? labels.sending : labels.send}
          </button>
        </div>
      </div>
    </div>
  );
}
