import { LogOut } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppDispatch } from '@/app/hooks';
import { logout } from '@/features/auth/model/auth-thunks';

export function SettingsLogoutSection() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();

  return (
    <button
      type="button"
      onClick={() => { void dispatch(logout()); }}
      className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50"
    >
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{t('settings.logout')}</p>
        <p className="text-xs text-muted-foreground">{t('settings.logoutDesc')}</p>
      </div>
      <LogOut className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
    </button>
  );
}
