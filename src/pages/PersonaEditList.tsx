import { useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ErrorMessage } from '@/components/ErrorMessage';
import {
  PageHeader,
  PageScrollArea,
  PageSection,
  SurfaceList,
  SurfaceListRow,
  SurfacePanel,
} from '@/components/PageChrome';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Pencil, Check, X } from 'lucide-react';
import { ROUTES } from '@/constants';
import { getErrorMessage } from '@/lib/errors';
import {
  usePersonasQuery,
  useUpdatePersonaMutation,
} from '@/features/persona/hooks/usePersonaQueries';
import { personaDisplayDescription } from '@/features/persona/lib/persona-display';
import { isOrgPersona, type Persona } from '@/types/persona';

function subtitle(p: Persona, language: string): string {
  return personaDisplayDescription(p, language);
}

export function PersonaEditList() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const personasQuery = usePersonasQuery();
  const updatePersonaMutation = useUpdatePersonaMutation();
  const personas = personasQuery.data ?? [];
  const loading = personasQuery.isPending && personas.length === 0;
  const [pageError, setPageError] = useState<string | null>(null);
  const error = pageError ?? (personasQuery.error ? getErrorMessage(personasQuery.error, t('errors.personasLoad')) : null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const saving = updatePersonaMutation.isPending;

  const startEdit = useCallback((p: Persona) => {
    setEditingId(p.id);
    setEditName(p.name);
    setEditDesc(p.description ?? '');
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingId(null);
  }, []);

  const saveEdit = useCallback(async (id: string) => {
    const name = editName.trim();
    if (!name) return;
    setPageError(null);
    try {
      await updatePersonaMutation.mutateAsync({
        id,
        request: { name, description: editDesc.trim() || undefined },
      });
      setEditingId(null);
    } catch (e) {
      setPageError(getErrorMessage(e, t('errors.personaUpdate')));
    }
  }, [editDesc, editName, t, updatePersonaMutation]);

  const { seeded, user } = useMemo(() => {
    const s = personas.filter(p => p.source === 'seed');
    const u = personas.filter(p => p.source !== 'seed');
    return { seeded: s, user: u };
  }, [personas]);

  const renderRow = (p: Persona) => {
    const isSeed = isOrgPersona(p);
    const isEditing = editingId === p.id && !isSeed;
    if (isEditing) {
      return (
        <SurfaceListRow key={p.id} className="items-start">
          <PersonaAvatar persona={p} size="sm" />
          <div className="min-w-0 flex-1 space-y-2">
            <Input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder={t('persona.form.name')}
              className="h-7 text-sm"
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveEdit(p.id);
                if (e.key === 'Escape') cancelEdit();
              }}
              autoFocus
            />
            <Input
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              placeholder={t('persona.form.description')}
              className="h-7 text-sm"
              onKeyDown={(e) => {
                if (e.key === 'Escape') cancelEdit();
              }}
            />
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => saveEdit(p.id)} disabled={saving}>
              <Check className="h-3.5 w-3.5 text-green-500" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={cancelEdit}>
              <X className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>
          </div>
        </SurfaceListRow>
      );
    }

    if (isSeed) {
      return (
        <SurfaceListRow key={p.id}>
          <PersonaAvatar persona={p} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">{p.name}</p>
            {subtitle(p, i18n.language) ? (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle(p, i18n.language)}</p>
            ) : null}
          </div>
        </SurfaceListRow>
      );
    }

    return (
      <SurfaceListRow key={p.id} className="group">
        <button
          type="button"
          onClick={() => navigate(`/persona/management/${p.id}`)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <PersonaAvatar persona={p} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">{p.name}</p>
            {subtitle(p, i18n.language) ? (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle(p, i18n.language)}</p>
            ) : null}
          </div>
        </button>
        <button
          type="button"
          onClick={() => startEdit(p)}
          className="h-6 w-6 inline-flex items-center justify-center rounded text-muted-foreground/0 group-hover:text-muted-foreground hover:bg-accent transition-all shrink-0"
          aria-label={t('persona.form.edit')}
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      </SurfaceListRow>
    );
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <PageScrollArea className="h-full py-6">
      <PageHeader
        title={t('persona.heading')}
        subtitle={t('persona.listSubtitle')}
        actions={(
          <Button size="sm" onClick={() => navigate(ROUTES.PERSONA_MANAGEMENT_NEW)}>
            <Plus className="h-4 w-4" />
            {t('persona.newButton')}
          </Button>
        )}
      />

      {error && <div className="mb-4"><ErrorMessage message={error} /></div>}

      {personas.length === 0 && (
        <SurfacePanel className="px-4 py-16 text-center">
          <p className="mb-4 text-sm font-medium text-muted-foreground">{t('persona.empty')}</p>
          <Button onClick={() => navigate(ROUTES.PERSONA_MANAGEMENT_NEW)}>
            <Plus className="h-4 w-4" />
            {t('persona.pool.createFirst')}
          </Button>
        </SurfacePanel>
      )}

      {seeded.length > 0 && (
        <PageSection title={t('persona.pool.builtIn')} className="mb-8" compact>
          <SurfaceList>{seeded.map(renderRow)}</SurfaceList>
        </PageSection>
      )}

      {user.length > 0 && (
        <PageSection title={t('persona.pool.yourPersonas')} className="mb-8" compact>
          <SurfaceList>{user.map(renderRow)}</SurfaceList>
        </PageSection>
      )}
    </PageScrollArea>
  );
}
