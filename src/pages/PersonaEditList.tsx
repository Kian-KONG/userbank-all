import { useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ErrorMessage } from '@/components/ErrorMessage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, ArrowLeft, Pencil, Check, X } from 'lucide-react';
import { ROUTES } from '@/constants';
import { getErrorMessage } from '@/lib/errors';
import {
  usePersonasQuery,
  useUpdatePersonaMutation,
} from '@/features/persona/hooks/usePersonaQueries';
import { isOrgPersona, type Persona } from '@/types/persona';

function subtitle(p: Persona): string {
  if (p.description) return p.description;
  return '';
}

export function PersonaEditList() {
  const { t } = useTranslation();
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
  }, [editDesc, editName, updatePersonaMutation]);

  const { seeded, user } = useMemo(() => {
    const s = personas.filter(p => p.source === 'seed');
    const u = personas.filter(p => p.source !== 'seed');
    return { seeded: s, user: u };
  }, [personas]);

  const renderRow = (p: Persona) => {
    const isSeed = isOrgPersona(p);
    const isEditing = editingId === p.id && !isSeed;
    return (
      <div key={p.id}>
        {isEditing ? (
          <div className="flex items-start gap-3 py-3">
            <PersonaAvatar persona={p} size="sm" />
            <div className="flex-1 min-w-0 space-y-2">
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
          </div>
        ) : isSeed ? (
          <div className="flex w-full items-center gap-4 py-3">
            <PersonaAvatar persona={p} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{p.name}</p>
              <p className="truncate text-xs text-muted-foreground">{subtitle(p)}</p>
            </div>
          </div>
        ) : (
          <button
            onClick={() => navigate(`/persona/management/${p.id}`)}
            className="w-full flex items-center gap-4 py-3 text-left hover:bg-accent/50 transition-colors group"
          >
            <PersonaAvatar persona={p} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{p.name}</p>
              <p className="text-xs text-muted-foreground truncate">{subtitle(p)}</p>
            </div>
            {!isSeed && (
              <button
                onClick={(e) => { e.stopPropagation(); startEdit(p); }}
                className="h-6 w-6 inline-flex items-center justify-center rounded text-muted-foreground/0 group-hover:text-muted-foreground hover:bg-accent transition-all shrink-0"
                aria-label={t('persona.form.edit')}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
          </button>
        )}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-[1120px] px-4 py-6 h-full flex flex-col">
      <div className="shrink-0 mb-8 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate(ROUTES.SETTINGS)}
            className="h-7 w-7 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0"
            aria-label={t('nav.settings')}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <h1 className="text-[1.25rem] font-bold">{t('persona.heading')}</h1>
        </div>
        <Button size="sm" onClick={() => navigate(ROUTES.PERSONA_MANAGEMENT_NEW)}>
          <Plus className="h-4 w-4" />
          {t('persona.newButton')}
        </Button>
      </div>

      {error && <div className="shrink-0 mb-4"><ErrorMessage message={error} /></div>}

      <div className="flex-1 overflow-y-auto scrollbar-none pb-6">
        {personas.length === 0 && (
          <p className="py-12 text-center text-muted-foreground">
            {t('persona.empty')}
          </p>
        )}

        {seeded.length > 0 && (
          <section className="mb-8">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('persona.pool.builtIn')}</h2>
            <div className="rounded-sm bg-background overflow-hidden divide-y divide-border">
              {seeded.map(renderRow)}
            </div>
          </section>
        )}

        {user.length > 0 && (
          <section className="mb-8">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('persona.pool.yourPersonas')}</h2>
            <div className="rounded-sm bg-background overflow-hidden divide-y divide-border">
              {user.map(renderRow)}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
