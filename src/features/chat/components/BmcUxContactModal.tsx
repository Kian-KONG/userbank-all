import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { apiClient } from '@/services/api-client';
import { type InterviewStyle } from '@/lib/interview-style';
import { ContactEmailForm } from '@/features/contact/components/ContactEmailForm';

interface Props {
  open: boolean;
  conversationId: string | null;
  disabled?: boolean;
  interviewStyle?: InterviewStyle;
  onClose: () => void;
  onSent: () => void;
}

export function BmcUxContactModal({
  open,
  conversationId,
  disabled = false,
  interviewStyle,
  onClose,
  onSent,
}: Props) {
  const { t } = useTranslation();
  const [sending, setSending] = useState(false);

  if (!open) return null;

  const handleClose = () => {
    if (sending) return;
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/40"
        onClick={handleClose}
        aria-label={t('common.close')}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bmc-ux-contact-modal-title"
        className="relative z-10 flex w-full max-w-lg flex-col rounded-lg border border-border bg-background shadow-lg"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div>
            <h2
              id="bmc-ux-contact-modal-title"
              className="text-lg font-semibold text-foreground"
            >
              {t('chat.assistEmail.title')}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t('chat.assistEmail.description')}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={sending}
            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover disabled:opacity-50"
            aria-label={t('common.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-4">
          <ContactEmailForm
            resetWhen={open}
            disabled={disabled || !conversationId}
            onSendingChange={setSending}
            labels={{
              messageLabel: t('chat.assistEmail.messageLabel'),
              messagePlaceholder: t('chat.assistEmail.messagePlaceholder'),
              send: t('chat.assistEmail.send'),
              sending: t('chat.assistEmail.sending'),
              hint: !conversationId ? t('chat.assistEmail.noConversation') : undefined,
              cancel: t('common.cancel'),
            }}
            errorMessages={{
              default: t('chat.assistEmail.error'),
              notConfigured: t('chat.assistEmail.notConfigured'),
            }}
            onSubmit={(message) => {
              if (!conversationId) {
                return Promise.reject(new Error('conversationId is required'));
              }
              return apiClient.contactBmcUx({ conversationId, message });
            }}
            onSuccess={() => {
              onSent();
              handleClose();
            }}
            onCancel={handleClose}
            interviewStyle={interviewStyle}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}
