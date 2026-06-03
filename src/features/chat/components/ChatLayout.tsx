import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PanelLeft, PanelRight, X } from 'lucide-react';
import { ChatNavRail } from './ChatNavRail';
import { cn } from '@/lib/utils';

interface Props {
  listPanel: ReactNode;
  mainPanel: ReactNode;
  personaPanel: ReactNode;
  toolbar: ReactNode;
}

export function ChatLayout({ listPanel, mainPanel, personaPanel, toolbar }: Props) {
  const { t } = useTranslation();
  const [listOpen, setListOpen] = useState(false);
  const [personaOpen, setPersonaOpen] = useState(false);

  const closeDrawers = () => {
    setListOpen(false);
    setPersonaOpen(false);
  };

  return (
    <div className="relative h-full flex min-h-0 bg-background">
      <ChatNavRail />

      {(listOpen || personaOpen) && (
        <button
          type="button"
          className="chat-drawer-overlay"
          onClick={closeDrawers}
          aria-label={t('common.close')}
        />
      )}

      <aside
        className={cn(
          'chat-drawer-panel left-0 md:left-14 w-[300px] xl:w-[340px] border-r',
          listOpen ? 'flex' : 'hidden lg:flex',
        )}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border lg:hidden shrink-0">
          <span className="text-sm font-semibold">{t('chat.chatsTitle')}</span>
          <button
            type="button"
            onClick={() => setListOpen(false)}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover"
            aria-label={t('common.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">{listPanel}</div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <div className="shrink-0 px-3 lg:px-4 py-2 flex items-center gap-1 border-b border-border lg:border-none lg:py-0 lg:min-h-0 lg:h-0 lg:overflow-hidden lg:invisible lg:pointer-events-none">
          <button
            type="button"
            onClick={() => {
              setPersonaOpen(false);
              setListOpen(true);
            }}
            className="lg:hidden h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover hover:text-foreground transition-colors"
            aria-label={t('chat.chatsTitle')}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          <div className="lg:hidden flex-1 min-w-0">{toolbar}</div>
          <button
            type="button"
            onClick={() => {
              setListOpen(false);
              setPersonaOpen(true);
            }}
            className="lg:hidden h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover hover:text-foreground transition-colors"
            aria-label={t('persona.pool.title')}
          >
            <PanelRight className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">{mainPanel}</div>
      </div>

      <aside
        className={cn(
          'chat-drawer-panel right-0 w-[300px] xl:w-[340px] border-l bg-sidebar',
          personaOpen ? 'flex' : 'hidden lg:flex',
        )}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border lg:hidden shrink-0">
          <span className="text-sm font-semibold">{t('persona.pool.title')}</span>
          <button
            type="button"
            onClick={() => setPersonaOpen(false)}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover"
            aria-label={t('common.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">{personaPanel}</div>
      </aside>
    </div>
  );
}
