import { useState, useEffect, useCallback } from 'react';
import type { Persona, CreatePersonaRequest, UpdatePersonaRequest } from '../types/persona';
import { personaClient } from '../services/persona-client';

export function usePersona() {
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPersonas = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await personaClient.list();
      setPersonas(res.personas);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load personas');
    } finally {
      setLoading(false);
    }
  }, []);

  const createPersona = useCallback(async (req: CreatePersonaRequest) => {
    setError(null);
    const persona = await personaClient.create(req);
    setPersonas((prev) => [...prev, persona]);
    return persona;
  }, []);

  const updatePersona = useCallback(async (id: string, req: UpdatePersonaRequest) => {
    setError(null);
    const updated = await personaClient.update(id, req);
    setPersonas((prev) => prev.map((p) => (p.id === id ? updated : p)));
    return updated;
  }, []);

  const deletePersona = useCallback(async (id: string) => {
    setError(null);
    await personaClient.delete(id);
    setPersonas((prev) => prev.filter((p) => p.id !== id));
  }, []);

  useEffect(() => {
    fetchPersonas();
  }, [fetchPersonas]);

  return {
    personas,
    loading,
    error,
    createPersona,
    updatePersona,
    deletePersona,
    refresh: fetchPersonas,
  };
}
