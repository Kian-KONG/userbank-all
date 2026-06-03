import { useTranslation } from 'react-i18next';
import { Bot } from 'lucide-react';

export function PersonaPanelPlaceholder() {
  const { t } = useTranslation();

  return (
    <div className="flex h-full flex-col items-center justify-center px-6 py-10 text-center bg-sidebar">
      <div className="h-14 w-14 rounded-full bg-sidebar-icon flex items-center justify-center mb-4">
        <Bot className="h-7 w-7 text-muted-foreground" />
      </div>
      <p className="text-sm text-muted-foreground leading-relaxed">
        {t('chat.pickPersona.panelPlaceholder')}
      </p>
    </div>
  );
}
