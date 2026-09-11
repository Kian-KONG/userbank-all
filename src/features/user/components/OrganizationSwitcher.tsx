import { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { organizationBinding } from '@/features/auth/logto-config';
import { useOrgFeatures } from '@/features/auth/hooks/useOrgFeatures';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import {
  selectApiTokenPhase,
  selectAvailableOrganizations,
  selectOrganizationId,
} from '@/features/auth/model/auth-selectors';
import { switchOrganization } from '@/features/auth/model/auth-thunks';
import { mergeOrganizationOptions, organizationDisplayName } from '@/features/auth/org-membership';

export function OrganizationSwitcher() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const storeOrgId = useAppSelector(selectOrganizationId);
  const memberships = useAppSelector(selectAvailableOrganizations);
  const apiTokenPhase = useAppSelector(selectApiTokenPhase);
  const { data } = useOrgFeatures();
  const [failed, setFailed] = useState(false);

  const orgId = data?.orgId ?? storeOrgId ?? null;
  const switching = apiTokenPhase === 'hydrating';
  const namedFromMe = data?.organizations ?? [];
  const options = mergeOrganizationOptions(memberships, namedFromMe, orgId, data?.orgName);
  const currentName = organizationDisplayName(
    data?.orgName || options.find((item) => item.id === orgId)?.name,
    orgId,
  );
  const canSwitch = organizationBinding !== 'env' && options.length > 1;

  useEffect(() => {
    setFailed(false);
  }, [orgId]);

  if (!canSwitch) {
    return (
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sidebar-icon">
          <Building2 className="h-[18px] w-[18px] text-foreground" strokeWidth={1.75} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground">{t('user.currentOrg')}</p>
          <p className="truncate text-xs text-muted-foreground">
            {currentName || t('user.unnamedOrg')}
          </p>
        </div>
      </div>
    );
  }

  const onChange = (nextOrgId: string) => {
    if (!nextOrgId || nextOrgId === orgId || switching) {
      return;
    }
    setFailed(false);
    void dispatch(switchOrganization(nextOrgId)).then((result) => {
      if (switchOrganization.fulfilled.match(result) && result.payload === false) {
        setFailed(true);
      }
      if (switchOrganization.rejected.match(result)) {
        setFailed(true);
      }
    });
  };

  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sidebar-icon">
        <Building2 className="h-[18px] w-[18px] text-foreground" strokeWidth={1.75} />
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <label htmlFor="user-org-switcher" className="text-sm font-medium text-foreground">
          {t('user.switchOrg')}
        </label>
        <select
          id="user-org-switcher"
          value={orgId ?? ''}
          disabled={switching}
          onChange={(event) => onChange(event.target.value)}
          className="flex w-full rounded-sm border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60"
          aria-label={t('user.switchOrg')}
        >
          {options.map((org) => (
            <option key={org.id} value={org.id}>
              {organizationDisplayName(org.name, org.id) || t('user.unnamedOrg')}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">
          {switching ? t('user.switchingOrg') : t('user.switchOrgHint')}
        </p>
        {failed && (
          <p className="text-xs text-destructive">{t('user.switchOrgFailed')}</p>
        )}
      </div>
    </div>
  );
}
