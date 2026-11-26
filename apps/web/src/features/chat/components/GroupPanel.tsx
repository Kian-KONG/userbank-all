import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Pencil, Users } from 'lucide-react';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { useAppSelector } from '@/app/hooks';
import { selectInterviewStyle } from '@/features/chat/model/chat-selectors';
import { ChatOutputSection } from './ChatOutputSection';
import { isOrgPersona, type Persona } from '@/types/persona';

interface Props {
  personas: Persona[];
  activeConversationId?: string | null;
}

export function GroupPanel({ personas, activeConversationId }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const interviewStyle = useAppSelector(selectInterviewStyle);

  return (
    <div className="h-full flex flex-col bg-sidebar">
      <div className="min-w-0 flex-1 overflow-y-auto scrollbar-none px-8 py-3 text-left">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sidebar-hover">
            <Users className="h-4 w-4 text-muted-foreground" />
          </div>
          <h2 className="truncate text-lg font-bold">{t('chat.groupPanel.title')}</h2>
        </div>

        <section className="mt-5">
          <h3 className="mb-2 text-sm font-bold">{t('chat.groupPanel.members')}</h3>
          <ul className="space-y-3">
            {personas.map((persona) => (
              <li key={persona.id} className="flex items-center gap-3">
                <PersonaAvatar persona={persona} size="sm" audience={interviewStyle} />
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <p className="truncate text-sm font-semibold text-foreground">{persona.name}</p>
                  {!isOrgPersona(persona) && (
                    <button
                      type="button"
                      onClick={() => navigate(`/persona/management/${persona.id}`)}
                      className="h-6 w-6 inline-flex shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover hover:text-foreground transition-colors"
                      aria-label={t('persona.form.edit')}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <ChatOutputSection conversationId={activeConversationId} audience={interviewStyle} />
      </div>
    </div>
  );
}
