import { KnowledgeContainer } from '../features/knowledge/components/KnowledgeContainer';

export function KnowledgePage() {
  return (
    <main className="mx-auto max-w-[800px] px-4 py-6">
      <h1 className="mb-6 border-b border-border pb-4 text-xl font-semibold">
        Knowledge Base
      </h1>
      <KnowledgeContainer />
    </main>
  );
}
