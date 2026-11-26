import { useTranslation } from 'react-i18next';
import { Globe } from 'lucide-react';

const languages: Record<string, string> = {
  en: 'English',
  zh: '中文',
  de: 'Deutsch',
};

interface LanguageSwitcherProps {
  className?: string;
}

export function LanguageSwitcher({ className }: LanguageSwitcherProps) {
  const { i18n, t } = useTranslation();

  return (
    <div className={className}>
      <div className="flex items-center gap-1.5 rounded-[8px] border border-border bg-background px-2.5 py-1.5">
        <Globe className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <select
          value={i18n.language.split('-')[0]}
          onChange={(e) => i18n.changeLanguage(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground border-none outline-none cursor-pointer appearance-none"
          aria-label={t('language.switch')}
        >
          {Object.entries(languages).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
