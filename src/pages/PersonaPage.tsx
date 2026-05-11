import { useTranslation } from 'react-i18next';
import { PersonaContainer } from '../features/persona/components/PersonaContainer';

export function PersonaPage() {
  const { t } = useTranslation();

  return (
    <main className="mx-auto max-w-[960px] px-4 py-6">
      <h1 className="mb-6 border-b border-border pb-4 text-xl font-semibold">
        {t('persona.pageTitle')}
      </h1>
      <PersonaContainer />
    </main>
  );
}
