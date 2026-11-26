import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { apiClient } from '@/services/api-client';
import { ContactEmailForm } from '@/features/contact/components/ContactEmailForm';

export function SettingsFeedbackSection() {
  const { t } = useTranslation();
  const location = useLocation();

  return (
    <div className="px-4 py-4">
      <ContactEmailForm
        showHeader
        footerAlign="between"
        labels={{
          title: t('settings.feedback.title'),
          description: t('settings.feedback.description'),
          messageLabel: t('settings.feedback.messageLabel'),
          messagePlaceholder: t('settings.feedback.messagePlaceholder'),
          send: t('settings.feedback.send'),
          sending: t('settings.feedback.sending'),
          sent: t('settings.feedback.sent'),
        }}
        errorMessages={{
          default: t('settings.feedback.error'),
          notConfigured: t('settings.feedback.notConfigured'),
        }}
        onSubmit={(message) => apiClient.contactFeedback({
          message,
          page: location.pathname,
        })}
      />
    </div>
  );
}
