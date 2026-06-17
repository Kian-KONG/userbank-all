import { useCallback, useState } from 'react';
import { getContactFormError, type ContactFormErrorMessages } from './contact-form';

export function useContactMessageForm() {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmedMessage = message.trim();
  const canSubmit = trimmedMessage.length > 0 && !sending;

  const reset = useCallback(() => {
    setMessage('');
    setError(null);
  }, []);

  const clearFeedback = useCallback(() => {
    setError(null);
  }, []);

  const submit = useCallback(async (
    action: (message: string) => Promise<unknown>,
    errorMessages: ContactFormErrorMessages,
  ): Promise<boolean> => {
    if (!trimmedMessage || sending) return false;

    setSending(true);
    setError(null);

    try {
      await action(trimmedMessage);
      setMessage('');
      return true;
    } catch (e) {
      setError(getContactFormError(e, errorMessages));
      return false;
    } finally {
      setSending(false);
    }
  }, [sending, trimmedMessage]);

  return {
    message,
    setMessage,
    sending,
    error,
    trimmedMessage,
    canSubmit,
    reset,
    clearFeedback,
    submit,
  };
}
