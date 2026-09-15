import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Building2, ChevronDown } from 'lucide-react';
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
import { mergeOrganizationOptions, namedOrganizations, organizationDisplayName } from '@/features/auth/org-membership';
import { USER_ORG_LIST_QUERY_ROOT } from '@/lib/query-keys';
import { cn } from '@/lib/utils';

export function OrganizationSwitcher() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const storeOrgId = useAppSelector(selectOrganizationId);
  const memberships = useAppSelector(selectAvailableOrganizations);
  const apiTokenPhase = useAppSelector(selectApiTokenPhase);
  const { data } = useOrgFeatures();
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [menuBox, setMenuBox] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const orgId = data?.orgId ?? storeOrgId ?? null;
  const switching = apiTokenPhase === 'hydrating';
  const options = namedOrganizations(mergeOrganizationOptions(
    memberships,
    data?.organizations ?? [],
    orgId,
    data?.orgName,
  ));
  const currentName = organizationDisplayName(
    options.find((item) => item.id === orgId)?.name || data?.orgName,
    orgId,
  );
  const canSwitch = organizationBinding !== 'env' && options.length > 1;

  useEffect(() => {
    setFailed(false);
  }, [orgId]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (containerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) {
      setMenuBox(null);
      return;
    }
    const update = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const gutter = 8;
      const spaceBelow = window.innerHeight - rect.bottom - gutter;
      const spaceAbove = rect.top - gutter;
      const openUp = spaceBelow < 160 && spaceAbove > spaceBelow;
      const maxHeight = Math.min(256, Math.max(120, openUp ? spaceAbove : spaceBelow));
      setMenuBox({
        top: openUp ? rect.top - maxHeight - 4 : rect.bottom + 4,
        left: rect.left,
        width: rect.width,
        maxHeight,
      });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open]);

  const onSelect = (nextOrgId: string) => {
    setOpen(false);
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
        <p className="text-sm font-medium text-foreground">
          {canSwitch ? t('user.switchOrg') : t('user.currentOrg')}
        </p>
        {canSwitch ? (
          <div ref={containerRef} className="relative">
            <button
              ref={buttonRef}
              type="button"
              onClick={() => {
                setOpen((value) => {
                  const next = !value;
                  if (next) {
                    void queryClient.invalidateQueries({ queryKey: [USER_ORG_LIST_QUERY_ROOT] });
                  }
                  return next;
                });
              }}
              disabled={switching}
              aria-haspopup="listbox"
              aria-expanded={open}
              aria-label={t('user.switchOrg')}
              className={cn(
                'flex h-9 w-full items-center gap-2 rounded-md border px-2.5 text-sm transition-colors',
                'border-border bg-background text-foreground',
                'hover:bg-sidebar-hover disabled:opacity-50',
                open && 'ring-1 ring-ring',
              )}
            >
              <span className="min-w-0 flex-1 truncate text-left">
                {currentName || t('user.switchOrg')}
              </span>
              <ChevronDown
                className={cn(
                  'h-4 w-4 shrink-0 text-muted-foreground transition-transform',
                  open && 'rotate-180',
                )}
              />
            </button>
            {open && menuBox && createPortal(
              <div
                ref={menuRef}
                role="listbox"
                style={{
                  top: menuBox.top,
                  left: menuBox.left,
                  width: menuBox.width,
                  maxHeight: menuBox.maxHeight,
                }}
                className="fixed z-[100] overflow-y-auto rounded-md border border-border bg-card py-1 shadow-lg"
              >
                {options.map((org) => {
                  const label = organizationDisplayName(org.name, org.id);
                  if (!label) return null;
                  return (
                    <button
                      key={org.id}
                      type="button"
                      role="option"
                      aria-selected={org.id === orgId}
                      onClick={() => onSelect(org.id)}
                      className={cn(
                        'flex w-full px-3 py-2 text-left text-sm transition-colors hover:bg-sidebar-hover',
                        org.id === orgId ? 'bg-sidebar-active font-medium text-foreground' : 'text-muted-foreground',
                      )}
                    >
                      <span className="whitespace-normal break-words">{label}</span>
                    </button>
                  );
                })}
              </div>,
              document.body,
            )}
          </div>
        ) : currentName ? (
          <p className="truncate text-xs text-muted-foreground">{currentName}</p>
        ) : null}
        {canSwitch && (
          <p className="text-xs text-muted-foreground">{t('user.switchOrgHint')}</p>
        )}
        {failed && (
          <p className="text-xs text-destructive">{t('user.switchOrgFailed')}</p>
        )}
      </div>
    </div>
  );
}
