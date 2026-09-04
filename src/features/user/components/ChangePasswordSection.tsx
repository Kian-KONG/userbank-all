import { KeyRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/ui/password-input';
import { AppError } from '@/lib/errors';
import { meClient } from '@/services/me-client';

export function ChangePasswordSection() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const resetForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSaved(false);
    if (newPassword !== confirmPassword) {
      setError(t('settings.password.mismatch'));
      return;
    }
    setSaving(true);
    try {
      await meClient.changePassword(currentPassword, newPassword);
      resetForm();
      setSaved(true);
    } catch (err) {
      setError(err instanceof AppError ? err.message : t('settings.password.error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50"
        aria-expanded={open}
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sidebar-icon">
          <KeyRound className="h-[18px] w-[18px] text-foreground" strokeWidth={1.75} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground">{t('settings.password.title')}</p>
          <p className="text-xs text-muted-foreground">{t('settings.password.description')}</p>
        </div>
      </button>
      {open && (
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3 border-t border-border px-4 py-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">{t('settings.password.current')}</span>
            <PasswordInput
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">{t('settings.password.next')}</span>
            <PasswordInput
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              minLength={8}
              required
            />
            <p className="text-xs text-muted-foreground">{t('settings.password.hint')}</p>
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">{t('settings.password.confirm')}</span>
            <PasswordInput
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              minLength={8}
              required
            />
          </label>
          {error && <p className="text-sm text-destructive">{error}</p>}
          {saved && <p className="text-sm text-muted-foreground">{t('settings.password.saved')}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => { setOpen(false); resetForm(); setError(null); setSaved(false); }}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t('common.saving') : t('settings.password.save')}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
