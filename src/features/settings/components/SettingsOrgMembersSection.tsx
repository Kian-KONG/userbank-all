import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { SurfaceList, SurfaceListRow } from '@/components/PageChrome';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/ui/password-input';
import { AppError } from '@/lib/errors';
import { meClient, type OrgMember } from '@/services/me-client';

function memberLabel(member: OrgMember): string {
  return member.name?.trim()
    || member.username?.trim()
    || member.primaryEmail?.trim()
    || member.id;
}

export function SettingsOrgMembersSection() {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ['org-users'] as const,
    queryFn: () => meClient.listOrgUsers(),
  });
  const [target, setTarget] = useState<OrgMember | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const members = useMemo(() => query.data ?? [], [query.data]);

  const handleReset = async (event: FormEvent) => {
    event.preventDefault();
    if (!target) return;
    setError(null);
    setSaving(true);
    try {
      await meClient.resetOrgUserPassword(target.id, newPassword);
      setSavedId(target.id);
      setTarget(null);
      setNewPassword('');
    } catch (err) {
      setError(err instanceof AppError ? err.message : t('settings.members.resetError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      {query.isPending && (
        <p className="px-4 py-3 text-sm text-muted-foreground">{t('common.loading')}</p>
      )}
      {query.isError && (
        <p className="px-4 py-3 text-sm text-destructive">
          {query.error instanceof AppError ? query.error.message : t('settings.members.loadError')}
        </p>
      )}
      {!query.isPending && !query.isError && members.length === 0 && (
        <p className="px-4 py-3 text-sm text-muted-foreground">{t('settings.members.empty')}</p>
      )}
      {members.length > 0 && (
        <SurfaceList>
          {members.map((member) => (
            <SurfaceListRow key={member.id}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">{memberLabel(member)}</p>
                {member.primaryEmail && member.primaryEmail !== memberLabel(member) && (
                  <p className="truncate text-xs text-muted-foreground">{member.primaryEmail}</p>
                )}
                {savedId === member.id && (
                  <p className="text-xs text-muted-foreground">{t('settings.members.resetSaved')}</p>
                )}
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => { setTarget(member); setError(null); setNewPassword(''); }}>
                {t('settings.members.reset')}
              </Button>
            </SurfaceListRow>
          ))}
        </SurfaceList>
      )}
      {target && (
        <form onSubmit={(event) => void handleReset(event)} className="space-y-3 rounded-[10px] border border-border px-4 py-4">
          <p className="text-sm font-medium">{t('settings.members.resetTitle', { name: memberLabel(target) })}</p>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">{t('settings.members.newPassword')}</span>
            <PasswordInput
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              minLength={8}
              required
            />
            <p className="text-xs text-muted-foreground">{t('settings.members.hint')}</p>
          </label>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => { setTarget(null); setNewPassword(''); setError(null); }}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t('common.saving') : t('settings.members.resetSave')}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
