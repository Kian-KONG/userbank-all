import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Bot, ChevronLeft } from 'lucide-react';
import { ROUTES } from '@/constants';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';
import {
  useAvailableChatModels,
  useChatModelsReady,
  useOrgFeatures,
} from '@/features/auth/hooks/useOrgFeatures';
import {
  clearChatModelLabConfig,
  createDefaultLabConfig,
  persistChatModelLabConfig,
  readChatModelLabConfigOrDefault,
  type ChatModelLabConfig,
} from '@/lib/chat-model-lab';
import { CHAT_MODELS, chatModelLabel, persistComposerChatModel, type ChatModelId } from '@/lib/chat-models';

export function ChatModelLabPage() {
  const { t } = useTranslation();
  const organizationId = useAppSelector(selectOrganizationId);
  const { data } = useOrgFeatures();
  const availableModels = useAvailableChatModels();
  const modelsReady = useChatModelsReady();
  const defaultApiUrl = data?.defaultLlmApiUrl ?? '';

  const [config, setConfig] = useState<ChatModelLabConfig>(() =>
    createDefaultLabConfig(defaultApiUrl),
  );
  const [saved, setSaved] = useState(false);
  const [keyError, setKeyError] = useState(false);

  useEffect(() => {
    if (!organizationId) return;
    setConfig(readChatModelLabConfigOrDefault(organizationId, defaultApiUrl));
    setKeyError(false);
  }, [organizationId, defaultApiUrl]);

  // The API rejects a custom endpoint without a custom key (HTTP 400), so the
  // form must require the key whenever a custom URL is set.
  const keyRequired = Boolean(config.apiUrl.trim());

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!organizationId) return;
    if (keyRequired && !config.apiKey.trim()) {
      setKeyError(true);
      return;
    }
    setKeyError(false);
    persistChatModelLabConfig(organizationId, config);
    persistComposerChatModel(organizationId, config.model);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  const handleReset = () => {
    if (!organizationId) return;
    clearChatModelLabConfig(organizationId);
    setConfig(createDefaultLabConfig(defaultApiUrl));
    setSaved(false);
  };

  return (
    <main className="mx-auto h-full max-w-[640px] overflow-y-auto px-4 py-6 scrollbar-none">
      <div className="mb-6 flex items-center gap-3">
        <Link
          to={ROUTES.USER}
          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent/50"
          aria-label={t('chatModelLab.back')}
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sidebar-icon">
            <Bot className="h-5 w-5 text-foreground" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-[1.25rem] font-bold">{t('chatModelLab.title')}</h1>
            <p className="truncate text-sm text-muted-foreground">{t('chatModelLab.subtitle')}</p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="overflow-hidden rounded-[10px] bg-background divide-y divide-border">
          <div className="space-y-1.5 px-4 py-4">
            <label htmlFor="lab-model" className="text-sm font-medium">
              {t('chatModelLab.model')}
            </label>
            <select
              id="lab-model"
              value={config.model}
              disabled={!modelsReady}
              onChange={(e) => setConfig((prev) => ({
                ...prev,
                model: e.target.value as ChatModelId,
              }))}
              className="flex w-full rounded-sm border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
            >
              {!modelsReady ? (
                <option value={config.model}>{t('common.loading')}</option>
              ) : (
                (availableModels.length > 0 ? availableModels : CHAT_MODELS).map((model) => (
                  <option key={model} value={model}>{chatModelLabel(model)}</option>
                ))
              )}
            </select>
          </div>

          <div className="space-y-1.5 px-4 py-4">
            <label htmlFor="lab-api-url" className="text-sm font-medium">
              {t('chatModelLab.apiUrl')}
            </label>
            <Input
              id="lab-api-url"
              type="url"
              value={config.apiUrl}
              placeholder={defaultApiUrl}
              onChange={(e) => setConfig((prev) => ({ ...prev, apiUrl: e.target.value }))}
            />
            <p className="text-xs text-muted-foreground">{t('chatModelLab.apiUrlHint')}</p>
          </div>

          <div className="space-y-1.5 px-4 py-4">
            <label htmlFor="lab-api-key" className="text-sm font-medium">
              {t('chatModelLab.apiKey')}
            </label>
            <Input
              id="lab-api-key"
              type="password"
              value={config.apiKey}
              autoComplete="off"
              required={keyRequired}
              aria-invalid={keyError || undefined}
              placeholder={keyRequired
                ? t('chatModelLab.apiKeyRequiredPlaceholder')
                : t('chatModelLab.apiKeyPlaceholder')}
              onChange={(e) => {
                setConfig((prev) => ({ ...prev, apiKey: e.target.value }));
                if (keyError) setKeyError(false);
              }}
            />
            {keyError && (
              <p className="text-xs text-destructive">{t('chatModelLab.apiKeyRequired')}</p>
            )}
            <p className="text-xs text-muted-foreground">{t('chatModelLab.apiKeyHint')}</p>
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">{t('chatModelLab.save')}</Button>
          <Button type="button" variant="outline" onClick={handleReset}>
            {t('chatModelLab.reset')}
          </Button>
          {saved && (
            <span className="text-sm text-muted-foreground">{t('chatModelLab.saved')}</span>
          )}
        </div>

        <p className="text-sm text-muted-foreground">{t('chatModelLab.note')}</p>
      </form>
    </main>
  );
}
