import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-keys';
import { personaClient } from '@/services/persona-client';

export function usePersonaNewsQuery(personaId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: personaId ? queryKeys.personaNews(personaId) : ['personas', 'missing', 'news'],
    queryFn: () => personaClient.getNews(personaId as string),
    enabled: Boolean(personaId) && enabled,
  });
}