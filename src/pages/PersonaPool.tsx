import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePersonaStore } from '@/stores/persona';
import { PersonaPoolCard } from '@/features/persona/components/PersonaPoolCard';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { Button } from '@/components/ui/button';
import { Pencil, Plus } from 'lucide-react';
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

export function PersonaPool() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { personas, loading, fetchPersonas } = usePersonaStore();

  useEffect(() => {
    fetchPersonas();
  }, [fetchPersonas]);

  const { categorized, uncategorized } = useMemo(() => {
    const cat: CategorizedPersonas = {};
    const uncat: Persona[] = [];

    for (const p of personas) {
      const category = getCategory(p.avatar);
      if (category) {
        if (!cat[category]) cat[category] = [];
        cat[category].push(p);
      } else {
        uncat.push(p);
      }
    }
    return { categorized: cat, uncategorized: uncat };
  }, [personas]);

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-[960px] px-4 py-6 h-full overflow-y-auto scrollbar-none">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{t('persona.pool.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('persona.pool.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate(ROUTES.PERSONA_EDIT)}
          >
            <Pencil className="h-4 w-4" />
            {t('persona.pool.manage')}
          </Button>
          <Button
            size="sm"
            onClick={() => navigate(ROUTES.PERSONA_EDIT_NEW)}
          >
            <Plus className="h-4 w-4" />
            {t('persona.pool.new')}
          </Button>
        </div>
      </div>

      {CATEGORIES.map((cat) => {
        const list = categorized[cat.key];
        if (!list || list.length === 0) return null;
        return (
          <section key={cat.key} className="mb-8">
            <h2 className="mb-3 text-lg font-semibold flex items-center gap-2">
              <span>{cat.icon}</span>
              {t(`persona.pool.${cat.key as 'characters' | 'developers' | 'creative' | 'thinkers'}`)}
            </h2>
            <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {list.map((p) => (
                <PersonaPoolCard
                  key={p.id}
                  persona={p}
                  onClick={() => navigate(`/persona/chat?persona=${p.id}`)}
                />
              ))}
            </div>
          </section>
        );
      })}

      {uncategorized.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-lg font-semibold flex items-center gap-2">
            <span>📋</span>
            {t('persona.pool.yourPersonas')}
          </h2>
          <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {uncategorized.map((p) => (
              <PersonaPoolCard
                key={p.id}
                persona={p}
                onClick={() => navigate(`/persona/chat?persona=${p.id}`)}
              />
            ))}
          </div>
        </section>
      )}

      {personas.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <p className="text-muted-foreground mb-4">{t('persona.pool.emptyDesc')}</p>
          <Button onClick={() => navigate(ROUTES.PERSONA_EDIT_NEW)}>
            <Plus className="h-4 w-4" />
            {t('persona.pool.createFirst')}
          </Button>
        </div>
      )}
    </main>
  );
}
