import { PersonaContainer } from '../features/persona/components/PersonaContainer';

export function PersonaPage() {
  return (
    <main className="mx-auto max-w-[960px] px-4 py-6">
      <h1 className="mb-6 border-b border-border pb-4 text-xl font-semibold">
        Persona Manager
      </h1>
      <PersonaContainer />
    </main>
  );
}
