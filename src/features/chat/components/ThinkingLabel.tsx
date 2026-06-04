import { useTranslation } from 'react-i18next';

export function ThinkingLabel() {
  const { t } = useTranslation();

  return (
    <span className="text-xs text-muted-foreground/50">
      {t('chat.thinking')}
    </span>
  );
}
