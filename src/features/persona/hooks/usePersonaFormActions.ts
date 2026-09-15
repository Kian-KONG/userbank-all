import { api } from '@/app/api';
import { wrapMutation } from '@/app/query-compat';

export function useGeneratePersonaPromptMutation() {
  const [trigger, result] = api.useGeneratePersonaPromptMutation();
  return wrapMutation(trigger, result);
}

export function useGeneratePersonaProfileMutation() {
  const [trigger, result] = api.useGeneratePersonaProfileMutation();
  return wrapMutation(trigger, result);
}

export function useUploadPersonaAvatarMutation(personaId: string) {
  const [trigger, result] = api.useUploadPersonaAvatarMutation();
  return wrapMutation(
    (file: File) => trigger({ personaId, file }),
    result,
  );
}
