import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { usePersonaStore } from '@/stores/persona';
import type { Persona, CreatePersonaRequest, UpdatePersonaRequest } from '@/types/persona';
import { PersonaCard } from './PersonaCard';
import { PersonaForm } from './PersonaForm';
import { PersonaDocumentPanel } from './PersonaDocumentPanel';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ErrorMessage } from '@/components/ErrorMessage';
import { Button } from '@/components/ui/button';
import { Plus } from 'lucide-react';

export function PersonaContainer() {
  const { t } = useTranslation();
  const { personas, loading, error, fetchPersonas, createPersona, updatePersona, deletePersona } = usePersonaStore();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Persona | null>(null);
  const [selectedPersonaId, setSelectedPersonaId] = useState<string | null>(null);

  useEffect(() => {
    fetchPersonas();
  }, [fetchPersonas]);

  const handleCreate = async (req: CreatePersonaRequest) => {
    await createPersona(req);
    setShowForm(false);
  };

  const handleUpdate = async (id: string, req: UpdatePersonaRequest) => {
    await updatePersona(id, req);
    setEditing(null);
  };

  const handleEdit = (persona: Persona) => {
    setEditing(persona);
    setShowForm(false);
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">
          {t('persona.heading')} ({personas.length})
        </h2>
        <Button
          size="sm"
          onClick={() => {
            setShowForm(true);
            setEditing(null);
          }}
        >
          <Plus className="h-4 w-4" />
          {t('persona.newButton')}
        </Button>
      </div>

      {error && <ErrorMessage message={error} />}

      {(showForm || editing) && (
        <PersonaForm
          editing={editing}
          onSave={handleCreate}
          onUpdate={handleUpdate}
          onCancel={() => {
            setShowForm(false);
            setEditing(null);
          }}
        />
      )}

      {personas.length === 0 && !showForm && (
        <p className="py-12 text-center text-muted-foreground">
          {t('persona.empty')}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {personas.map((p) => (
          <div key={p.id} onClick={() => setSelectedPersonaId(selectedPersonaId === p.id ? null : p.id)} className="cursor-pointer">
            <PersonaCard
              persona={p}
              onEdit={handleEdit}
              onDelete={deletePersona}
              selected={selectedPersonaId === p.id}
            />
          </div>
        ))}
      </div>

      {selectedPersonaId && (
        <PersonaDocumentPanel personaId={selectedPersonaId} />
      )}
    </div>
  );
}
