import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePersonaStore } from '@/stores/persona';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ErrorMessage } from '@/components/ErrorMessage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, LayoutGrid, Pencil, Check, X } from 'lucide-react';
import { ROUTES } from '@/constants';
import type { Persona } from '@/types/persona';

const CATEGORIES: { key: string; label: string; icon: string }[] = [
  { key: 'characters', label: 'Characters', icon: '🎭' },
  { key: 'developers', label: 'Developers', icon: '💻' },
  { key: 'creative', label: 'Creative', icon: '✍️' },
  { key: 'thinkers', label: 'Thinkers', icon: '🧠' },
];

interface CategorizedPersonas {
  [category: string]: Persona[];
}

function getCategory(avatar: string | undefined): string | null {
  if (avatar?.startsWith('emoji:')) {
    if (avatar.includes('🎅') || avatar.includes('👨‍💼') || avatar.includes('🎭') || avatar.includes('🏛️')) return 'characters';
    if (avatar.includes('⚛️') || avatar.includes('🦀') || avatar.includes('🐍')) return 'developers';
    if (avatar.includes('✍️') || avatar.includes('📝')) return 'creative';
    if (avatar.includes('🔬')) return 'thinkers';
  }
  return null;
}

function subtitle(p: Persona): string {
  const t = p.traits;
  if (t?.style) return t.style;
  if (t?.identity) return t.identity;
  if (t?.expertise?.length) return t.expertise[0];
  if (p.description) return p.description;
  return '';
}

export function PersonaEditList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { personas, loading, error, fetchPersonas, updatePersona } = usePersonaStore();

  useEffect(() => {
    fetchPersonas();
  }, [fetchPersonas]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [saving, setSaving] = useState(false);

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
    setSaving(true);
    try {
      await updatePersona(id, { name, description: editDesc.trim() || undefined });
      setEditingId(null);
    } finally {
      setSaving(false);
    }
  }, [editName, editDesc, updatePersona]);

  const byCategory = (() => {
    const cat: CategorizedPersonas = {};
    const uncat: Persona[] = [];
    for (const p of personas) {
      const c = getCategory(p.avatar);
      if (c) {
        if (!cat[c]) cat[c] = [];
        cat[c].push(p);
      } else {
        uncat.push(p);
      }
    }
    if (uncat.length > 0) cat.your = uncat;
    return cat;
  })();

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-[960px] px-4 pt-6 h-full flex flex-col">
      <div className="shrink-0 mb-8 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate(ROUTES.PERSONA)}
            className="h-7 w-7 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0"
            aria-label={t('persona.pool.back')}
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <h1 className="text-2xl font-bold">{t('persona.heading')}</h1>
        </div>
        <Button size="sm" onClick={() => navigate(ROUTES.PERSONA_EDIT_NEW)}>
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

        {CATEGORIES.map((cat) => {
          const list = byCategory[cat.key];
          if (!list || list.length === 0) return null;
          return (
            <section key={cat.key} className="mb-8">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <span>{cat.icon}</span>
                {t(`persona.pool.${cat.key as 'characters' | 'developers' | 'creative' | 'thinkers'}`)}
                <span className="ml-auto text-xs font-normal normal-case tracking-normal">{list.length}</span>
              </h2>
              <div className="rounded-xl border border-border bg-card overflow-hidden divide-y divide-border">
                {list.map((p) => {
                  const isEditing = editingId === p.id;
                  return (
                    <div key={p.id}>
                      {isEditing ? (
                        <div className="flex items-start gap-3 px-4 py-3">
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
                      ) : (
                        <button
                          onClick={() => navigate(`/persona/edit/${p.id}`)}
                          className="w-full flex items-center gap-4 px-4 py-3 text-left hover:bg-accent/50 transition-colors group"
                        >
                          <PersonaAvatar persona={p} size="sm" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{p.name}</p>
                            <p className="text-xs text-muted-foreground truncate">{subtitle(p)}</p>
                          </div>
                          <button
                            onClick={(e) => { e.stopPropagation(); startEdit(p); }}
                            className="h-6 w-6 inline-flex items-center justify-center rounded text-muted-foreground/0 group-hover:text-muted-foreground hover:bg-accent transition-all shrink-0"
                            aria-label={t('persona.form.edit')}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}

        {byCategory.your && byCategory.your.length > 0 && (
          <section className="mb-8">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <span>📋</span>
              {t('persona.pool.yourPersonas')}
              <span className="ml-auto text-xs font-normal normal-case tracking-normal">{byCategory.your.length}</span>
            </h2>
            <div className="rounded-xl border border-border bg-card overflow-hidden divide-y divide-border">
              {byCategory.your.map((p) => {
                const isEditing = editingId === p.id;
                return (
                  <div key={p.id}>
                    {isEditing ? (
                      <div className="flex items-start gap-3 px-4 py-3">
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
                    ) : (
                      <button
                        onClick={() => navigate(`/persona/edit/${p.id}`)}
                        className="w-full flex items-center gap-4 px-4 py-3 text-left hover:bg-accent/50 transition-colors group"
                      >
                        <PersonaAvatar persona={p} size="sm" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{p.name}</p>
                          <p className="text-xs text-muted-foreground truncate">{subtitle(p)}</p>
                        </div>
                        <button
                          onClick={(e) => { e.stopPropagation(); startEdit(p); }}
                          className="h-6 w-6 inline-flex items-center justify-center rounded text-muted-foreground/0 group-hover:text-muted-foreground hover:bg-accent transition-all shrink-0"
                          aria-label={t('persona.form.edit')}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
