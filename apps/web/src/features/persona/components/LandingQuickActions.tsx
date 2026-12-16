import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Briefcase, ChevronDown, Lightbulb, MessageSquare, Plus, ShoppingBag, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { NewChatPersonaModal } from '@/features/chat/components/NewChatPersonaModal';
import { useUploadProductCsvMutation } from '@/features/product/hooks/useProductProjectQueries';
import { getErrorMessage } from '@/lib/errors';
import { INTERVIEW_THEME, type InterviewStyle } from '@/lib/interview-style';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/constants';
import { useAppDispatch } from '@/app/hooks';
import { startDraftConversation } from '@/features/chat/model/chat-slice';
import type { Persona } from '@/types/persona';

const ACTION_BTN =
  'flex h-10 items-center gap-2 rounded-[5px] border border-border bg-background px-4 text-xs font-medium hover:bg-sidebar-hover transition-colors';

const DROPDOWN_PANEL =
  'absolute left-0 top-[calc(100%+6px)] z-30 min-w-[240px] overflow-hidden rounded-[10px] border border-border bg-background shadow-lg';

const DROPDOWN_ITEM =
  'flex h-10 w-full items-center gap-2.5 px-3 text-left text-xs font-medium transition-colors hover:bg-sidebar-nav-hover disabled:cursor-not-allowed disabled:opacity-50';

function buildPersonaQuery(ids: string[]): string {
  if (ids.length === 0) return '';
  if (ids.length === 1) return `?persona=${ids[0]}`;
  return `?personas=${ids.join(',')}`;
}

function DropdownPanel({ open, children }: { open: boolean; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className={DROPDOWN_PANEL} role="menu">
      {children}
    </div>
  );
}

function DropdownIcon({ color, children }: { color?: string; children: ReactNode }) {
  if (!color) {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
        {children}
      </span>
    );
  }
  return (
    <span
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
      style={{ backgroundColor: `${color}33`, color }}
    >
      {children}
    </span>
  );
}

interface Props {
  personas: Persona[];
}

export function LandingQuickActions({ personas }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const uploadCsvMutation = useUploadProductCsvMutation();
  const dispatch = useAppDispatch();
  const rootRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [ideaMenuOpen, setIdeaMenuOpen] = useState(false);
  const [pendingNewStyle, setPendingNewStyle] = useState<InterviewStyle | null>(null);
  const [ideaError, setIdeaError] = useState<string | null>(null);

  const b2bTheme = INTERVIEW_THEME.interview_b2b;
  const b2cTheme = INTERVIEW_THEME.interview_b2c;
  const csvUploading = uploadCsvMutation.isPending;

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setChatMenuOpen(false);
        setIdeaMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  const handleStartChat = (style: InterviewStyle) => {
    setChatMenuOpen(false);
    setPendingNewStyle(style);
  };

  const handleChatConfirm = (personaIds: string[]) => {
    if (!pendingNewStyle || personaIds.length === 0) return;
    dispatch(startDraftConversation({ personaIds, style: pendingNewStyle }));
    setPendingNewStyle(null);
    navigate(`${ROUTES.PERSONA_CHAT}${buildPersonaQuery(personaIds)}`);
  };

  const handleCsvUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setIdeaError(null);
    setIdeaMenuOpen(false);
    try {
      const csvData = await uploadCsvMutation.mutateAsync(file);
      navigate(ROUTES.IDEA_NEW, { state: csvData });
    } catch (err) {
      setIdeaError(getErrorMessage(err, t('errors.csvUpload')));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div ref={rootRef} className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap items-start gap-2">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setIdeaMenuOpen(false);
              setChatMenuOpen((open) => !open);
            }}
            className={cn(ACTION_BTN, chatMenuOpen && 'bg-sidebar-hover')}
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0" />
            <span>{t('landing.quickActions.startChat')}</span>
            <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 transition-transform', chatMenuOpen && 'rotate-180')} />
          </button>

          <DropdownPanel open={chatMenuOpen}>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleStartChat('interview_b2b')}
              className={DROPDOWN_ITEM}
              style={{ color: b2bTheme.solid }}
            >
              <DropdownIcon color={b2bTheme.solid}>
                <Briefcase className="h-3.5 w-3.5" />
              </DropdownIcon>
              <span>{t('chat.newB2BChat')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleStartChat('interview_b2c')}
              className={DROPDOWN_ITEM}
              style={{ color: b2cTheme.solid }}
            >
              <DropdownIcon color={b2cTheme.solid}>
                <ShoppingBag className="h-3.5 w-3.5" />
              </DropdownIcon>
              <span>{t('chat.newB2CChat')}</span>
            </button>
          </DropdownPanel>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setChatMenuOpen(false);
              setIdeaMenuOpen((open) => !open);
            }}
            className={cn(ACTION_BTN, ideaMenuOpen && 'bg-sidebar-hover')}
          >
            <Lightbulb className="h-3.5 w-3.5 shrink-0" />
            <span>{t('landing.quickActions.uploadIdeas')}</span>
            <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 transition-transform', ideaMenuOpen && 'rotate-180')} />
          </button>

          <DropdownPanel open={ideaMenuOpen}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={handleCsvUpload}
              className="hidden"
            />
            <button
              type="button"
              role="menuitem"
              disabled={csvUploading}
              onClick={() => fileInputRef.current?.click()}
              className={DROPDOWN_ITEM}
            >
              <DropdownIcon>
                <Upload className="h-3.5 w-3.5" />
              </DropdownIcon>
              <span>{t('product.uploadCsv')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIdeaMenuOpen(false);
                navigate(ROUTES.IDEA_NEW);
              }}
              className={DROPDOWN_ITEM}
            >
              <DropdownIcon>
                <Plus className="h-3.5 w-3.5" />
              </DropdownIcon>
              <span>{t('product.newProject')}</span>
            </button>
          </DropdownPanel>
        </div>
      </div>

      {ideaError && <p className="text-xs text-destructive">{ideaError}</p>}

      <NewChatPersonaModal
        open={pendingNewStyle !== null}
        style={pendingNewStyle ?? 'interview_b2b'}
        personas={personas}
        onClose={() => setPendingNewStyle(null)}
        onSelect={handleChatConfirm}
      />
    </div>
  );
}
