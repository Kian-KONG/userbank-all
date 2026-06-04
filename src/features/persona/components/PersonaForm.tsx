import { useEffect, useState, useRef, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Upload, Sparkles, X } from 'lucide-react';
import {
  useGeneratePersonaPromptMutation,
  useUploadPersonaAvatarMutation,
} from '@/features/persona/hooks/usePersonaFormActions';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getErrorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';
import type { Persona, CreatePersonaRequest, UpdatePersonaRequest } from '@/types/persona';

interface Props {
  editing?: Persona | null;
  onSave: (req: CreatePersonaRequest) => Promise<void>;
  onUpdate: (id: string, req: UpdatePersonaRequest) => Promise<void>;
  onCancel: () => void;
  children?: React.ReactNode;
}

const MODELS = ['deepseek-v4-pro', 'deepseek-chat'];

export function PersonaForm({ editing, onSave, onUpdate, onCancel, children }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState(editing?.name ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [systemPrompt, setSystemPrompt] = useState(editing?.systemPrompt ?? '');
  const [avatarUrl, setAvatarUrl] = useState(editing?.avatar ?? '');
  const [model, setModel] = useState(editing?.model ?? 'deepseek-v4-pro');
  const [temperature, setTemperature] = useState(editing?.temperature?.toString() ?? '0.7');
  const [newsEnabled, setNewsEnabled] = useState(editing?.newsEnabled ?? false);
  const [newsQuery, setNewsQuery] = useState(editing?.context?.newsQuery ?? '');
  const [newsAliases, setNewsAliases] = useState((editing?.context?.aliases ?? []).join(', '));
  const [newsTopics, setNewsTopics] = useState((editing?.context?.topics ?? []).join(', '));
  const [newsLocale, setNewsLocale] = useState(editing?.context?.locale ?? '');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);
  const [promptDesc, setPromptDesc] = useState('');
  const [generated, setGenerated] = useState<{ name: string; description: string; systemPrompt: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const generatePromptMutation = useGeneratePersonaPromptMutation();
  const uploadAvatarMutation = useUploadPersonaAvatarMutation(editing?.id ?? '');
  const generating = generatePromptMutation.isPending;
  const avatarUploading = uploadAvatarMutation.isPending;

  const displayAvatar = avatarUrl || undefined;
  const previewPersona = { name, avatar: displayAvatar } as Persona;

  useEffect(() => {
    setName(editing?.name ?? '');
    setDescription(editing?.description ?? '');
    setSystemPrompt(editing?.systemPrompt ?? '');
    setAvatarUrl(editing?.avatar ?? '');
    setModel(editing?.model ?? 'deepseek-v4-pro');
    setTemperature(editing?.temperature?.toString() ?? '0.7');
    setNewsEnabled(editing?.newsEnabled ?? false);
    setNewsQuery(editing?.context?.newsQuery ?? '');
    setNewsAliases((editing?.context?.aliases ?? []).join(', '));
    setNewsTopics((editing?.context?.topics ?? []).join(', '));
    setNewsLocale(editing?.context?.locale ?? '');
    setFormError(null);
  }, [editing?.id]);

  const handleGenerate = async () => {
    if (!promptDesc.trim()) return;
    setFormError(null);
    try {
      const res = await generatePromptMutation.mutateAsync({
        description: promptDesc.trim(),
        existingPrompt: systemPrompt.trim() || undefined,
      });
      setGenerated({ name: res.name, description: res.description, systemPrompt: res.systemPrompt });
      setPromptDesc('');
    } catch (err) {
      setFormError(getErrorMessage(err, 'Failed to generate a persona draft.'));
    }
  };

  const applyGenerated = () => {
    if (!generated) return;
    setName(generated.name);
    setDescription(generated.description);
    setSystemPrompt(generated.systemPrompt);
    setGenerated(null);
  };

  const splitList = (value: string) => value.split(',').map((item) => item.trim()).filter(Boolean);

  const buildPayload = () => {
    const context = {
      newsQuery: newsQuery.trim() || undefined,
      aliases: splitList(newsAliases),
      topics: splitList(newsTopics),
      locale: newsLocale.trim() || undefined,
    };

    return {
      name: name.trim(),
      description: description.trim(),
      systemPrompt: systemPrompt.trim(),
      avatar: avatarUrl.trim() || undefined,
      model: model || undefined,
      temperature: temperature ? parseFloat(temperature) : undefined,
      newsEnabled,
      context,
    };
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !systemPrompt.trim()) return;
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await onUpdate(editing.id, buildPayload());
      } else {
        await onSave(buildPayload());
      }
    } catch (err) {
      setFormError(getErrorMessage(err, 'Failed to save the persona.'));
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editing) return;

    setFormError(null);
    try {
      const data = await uploadAvatarMutation.mutateAsync(file);
      setAvatarUrl(data.avatar);
    } catch (err) {
      setFormError(getErrorMessage(err, 'Failed to upload the avatar.'));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <Card className="bg-background">
      <form onSubmit={handleSubmit}>
        <CardHeader>
          <CardTitle>{editing ? editing.name : t('persona.form.create')}</CardTitle>
        </CardHeader>
        <CardContent className={children ? 'space-y-4 pb-4' : 'space-y-4'}>

          {formError && (
            <div className="rounded-sm border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </div>
          )}

          <div className="rounded-sm border border-border p-4 space-y-3">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <span className="text-sm font-medium">{t('persona.form.autoGenerate')}</span>
            </div>
            <textarea
              value={promptDesc}
              onChange={(e) => setPromptDesc(e.target.value)}
              placeholder={t('persona.form.generateDesc')}
              rows={3}
              className="flex w-full rounded-sm border border-input bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-y"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={handleGenerate}
              disabled={generating || !promptDesc.trim()}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {generating ? t('persona.form.generating') : t('persona.form.generateBtn')}
            </Button>
          </div>

          {generated && (
            <div className="rounded-sm border border-primary/30 bg-primary/5 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-primary">{t('persona.form.preview')}</span>
                <button
                  type="button"
                  onClick={() => setGenerated(null)}
                  className="h-5 w-5 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground transition-colors"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <div className="space-y-2">
                <div>
                  <span className="text-xs font-semibold text-muted-foreground">{t('persona.form.name')}</span>
                  <p className="text-sm mt-0.5">{generated.name}</p>
                </div>
                <div>
                  <span className="text-xs font-semibold text-muted-foreground">{t('persona.form.description')}</span>
                  <p className="text-sm mt-0.5 text-muted-foreground">{generated.description}</p>
                </div>
                <div>
                  <span className="text-xs font-semibold text-muted-foreground">{t('persona.form.systemPrompt')}</span>
                  <p className="text-xs mt-0.5 text-muted-foreground max-h-24 overflow-y-auto whitespace-pre-wrap">{generated.systemPrompt}</p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={applyGenerated}
              >
                {t('persona.form.useAll')}
              </Button>
            </div>
          )}

          <div className="flex items-start gap-4">
            <div className="flex flex-col items-center gap-2 shrink-0">
              <PersonaAvatar persona={previewPersona} size="md" />
              {editing && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={avatarUploading}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {avatarUploading ? '...' : t('persona.form.avatarUpload')}
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </>
              )}
            </div>
            <div className="flex-1 space-y-1.5">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{t('persona.form.name')}</label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('persona.form.namePlaceholder')}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{t('persona.form.avatar')}</label>
                <Input
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder={t('persona.form.avatarUrlPlaceholder')}
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">{t('persona.form.description')}</label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('persona.form.descriptionPlaceholder')}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">{t('persona.form.systemPrompt')}</label>
            <textarea
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder={t('persona.form.systemPromptPlaceholder')}
              rows={5}
              required
              className="flex w-full rounded-sm border border-input bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 resize-y min-h-[100px]"
            />
          </div>

          <div className={cn(showAdvanced && 'border-t border-border pt-3')}>
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <ChevronDown className={cn('h-3 w-3 transition-transform', showAdvanced && 'rotate-180')} />
              {t('persona.form.advanced')}
            </button>

            {showAdvanced && (
              <div className="mt-3 space-y-3">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">{t('persona.form.model')}</label>
                  <select
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="flex w-full rounded-sm border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    {MODELS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">{t('persona.form.temperature')}</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min="0"
                      max="2"
                      step="0.1"
                      value={temperature}
                      onChange={(e) => setTemperature(e.target.value)}
                      className="flex-1"
                    />
                    <span className="text-sm text-muted-foreground w-8 text-right tabular-nums">
                      {temperature}
                    </span>
                  </div>
                </div>
                <div className="rounded-sm border border-border p-3 space-y-3">
                  <label className="flex items-start gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={newsEnabled}
                      onChange={(e) => setNewsEnabled(e.target.checked)}
                      className="mt-1"
                    />
                    <span>
                      {t('persona.form.newsEnabled')}
                      <span className="block text-xs font-normal text-muted-foreground">
                        {t('persona.form.newsEnabledDesc')}
                      </span>
                    </span>
                  </label>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">{t('persona.form.newsQuery')}</label>
                    <Input
                      value={newsQuery}
                      onChange={(e) => setNewsQuery(e.target.value)}
                      placeholder={t('persona.form.newsQueryPlaceholder')}
                    />
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium">{t('persona.form.newsAliases')}</label>
                      <Input
                        value={newsAliases}
                        onChange={(e) => setNewsAliases(e.target.value)}
                        placeholder={t('persona.form.newsAliasesPlaceholder')}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium">{t('persona.form.newsTopics')}</label>
                      <Input
                        value={newsTopics}
                        onChange={(e) => setNewsTopics(e.target.value)}
                        placeholder={t('persona.form.newsTopicsPlaceholder')}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">{t('persona.form.newsLocale')}</label>
                    <Input
                      value={newsLocale}
                      onChange={(e) => setNewsLocale(e.target.value)}
                      placeholder={t('persona.form.newsLocalePlaceholder')}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

        </CardContent>
        {children && (
          <div className="px-6 pb-6">{children}</div>
        )}
        <CardFooter className="flex justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('persona.form.cancel')}
          </Button>
          <Button type="submit" disabled={saving || !name.trim() || !systemPrompt.trim()}>
            {saving ? t('persona.form.saving') : editing ? t('persona.form.update') : t('persona.form.createBtn')}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
