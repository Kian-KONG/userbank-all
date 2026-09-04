import { useEffect, useState, useRef, useMemo, type CSSProperties, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Upload, Sparkles } from 'lucide-react';
import {
  useGeneratePersonaProfileMutation,
  useUploadPersonaAvatarMutation,
} from '@/features/persona/hooks/usePersonaFormActions';
import {
  getSegmentFields,
  getGeneratorId,
  mapProfileToFields,
  composeSystemPrompt,
  isFieldFilled,
  type PersonaSegment,
} from '@/features/persona/lib/segment-fields';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getErrorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { INTERVIEW_THEME, segmentToInterviewStyle } from '@/lib/interview-style';
import type { Persona, PersonaTraits, CreatePersonaRequest, UpdatePersonaRequest } from '@/types/persona';

interface Props {
  editing?: Persona | null;
  onSave: (req: CreatePersonaRequest) => Promise<void>;
  onUpdate: (id: string, req: UpdatePersonaRequest) => Promise<void>;
  onCancel: () => void;
  children?: React.ReactNode;
  showSystemPrompt?: boolean;
}

const MODELS = ['deepseek-v4-pro', 'deepseek-chat'];

type TraitValues = Record<string, string>;

function initTraitValues(persona?: Persona | null): TraitValues {
  const traits = persona?.traits ?? {};
  const values: TraitValues = {};
  for (const [key, value] of Object.entries(traits)) {
    if (value === undefined || value === null) continue;
    if (typeof value === 'string' || typeof value === 'number') {
      values[key] = String(value);
    }
  }
  return values;
}

export function PersonaForm({ editing, onSave, onUpdate, onCancel, children, showSystemPrompt }: Props) {
  const { t } = useTranslation();
  const [segment, setSegment] = useState<PersonaSegment>(editing?.traits?.segment ?? 'B2C');
  const [name, setName] = useState(editing?.name ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [systemPrompt, setSystemPrompt] = useState(editing?.systemPrompt ?? '');
  const [promptManuallyEdited, setPromptManuallyEdited] = useState(Boolean(editing?.systemPrompt));
  const [traitValues, setTraitValues] = useState<TraitValues>(initTraitValues(editing));
  const [latentAxes, setLatentAxes] = useState<Record<string, string> | undefined>(editing?.traits?.latentAxes);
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
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const generateProfileMutation = useGeneratePersonaProfileMutation();
  const uploadAvatarMutation = useUploadPersonaAvatarMutation(editing?.id ?? '');
  const generating = generateProfileMutation.isPending;
  const avatarUploading = uploadAvatarMutation.isPending;

  const displayAvatar = avatarUrl || undefined;
  const previewPersona = { name, avatar: displayAvatar } as Persona;

  const labelFor = (labelKey: string) => t(`persona.segmentFields.${labelKey}`);
  const segmentFields = useMemo(() => getSegmentFields(segment), [segment]);
  const segmentStyle = segmentToInterviewStyle(segment);
  const theme = segmentStyle ? INTERVIEW_THEME[segmentStyle] : null;

  // HSL components for each segment — drive --ring, --primary, and
  // --primary-foreground so that focus rings, the cancel button, and the
  // auto-generate Sparkles icon follow the segment. We intentionally do
  // NOT override --input: unfocused input borders stay neutral; only the
  // focus ring picks up the segment color.
  const segmentHsl = segment === 'B2B' ? '201 100% 46%' : '176 42% 44%';
  const formVarsStyle: CSSProperties | undefined = theme
    ? ({
        '--ring': segmentHsl,
        '--primary': segmentHsl,
        '--primary-foreground': '0 0% 100%',
      } as CSSProperties)
    : undefined;

  useEffect(() => {
    setSegment(editing?.traits?.segment ?? 'B2C');
    setName(editing?.name ?? '');
    setDescription(editing?.description ?? '');
    setSystemPrompt(editing?.systemPrompt ?? '');
    setPromptManuallyEdited(Boolean(editing?.systemPrompt));
    setTraitValues(initTraitValues(editing));
    setLatentAxes(editing?.traits?.latentAxes);
    setAvatarUrl(editing?.avatar ?? '');
    setModel(editing?.model ?? 'deepseek-v4-pro');
    setTemperature(editing?.temperature?.toString() ?? '0.7');
    setNewsEnabled(editing?.newsEnabled ?? false);
    setNewsQuery(editing?.context?.newsQuery ?? '');
    setNewsAliases((editing?.context?.aliases ?? []).join(', '));
    setNewsTopics((editing?.context?.topics ?? []).join(', '));
    setNewsLocale(editing?.context?.locale ?? '');
    setFormError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.id]);

  const buildTraits = (): PersonaTraits => {
    const traits: PersonaTraits = {
      ...(editing?.traits ?? {}),
      segment,
      latentAxes,
    };
    for (const field of segmentFields) {
      if (field.key === 'name') continue;
      const raw = (traitValues[field.key] ?? '').trim();
      if (field.key === 'gender') {
        traits.gender = raw === 'female' ? 'female' : raw === 'male' ? 'male' : raw === 'unisex' ? 'unisex' : undefined;
      } else if (field.key === 'age') {
        const num = parseInt(raw.replace(/[^0-9]/g, ''), 10);
        traits.age = Number.isNaN(num) ? undefined : num;
      } else {
        (traits as Record<string, unknown>)[field.key] = raw || undefined;
      }
    }
    return traits;
  };

  // Auto-compose the system prompt from the structured fields unless the user
  // has manually edited it.
  useEffect(() => {
    if (promptManuallyEdited) return;
    setSystemPrompt(composeSystemPrompt(segment, name, buildTraits(), labelFor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segment, name, traitValues, latentAxes, promptManuallyEdited]);

  const setTrait = (key: string, value: string) => {
    setTraitValues((prev) => ({ ...prev, [key]: value }));
  };

  const handleGenerate = async () => {
    if (!promptDesc.trim()) return;
    setFormError(null);
    try {
      const res = await generateProfileMutation.mutateAsync({
        generatorId: getGeneratorId(segment),
        input: promptDesc.trim(),
      });
      const mapped = mapProfileToFields(res.profile, segment);
      if (mapped.name) setName(mapped.name);
      if (mapped.description) setDescription(mapped.description);

      const nextValues: TraitValues = {};
      for (const [key, value] of Object.entries(mapped.traits)) {
        if (value === undefined || value === null) continue;
        if (typeof value === 'string' || typeof value === 'number') {
          nextValues[key] = String(value);
        }
      }
      setTraitValues(nextValues);
      setLatentAxes(mapped.traits.latentAxes);
      // Let the auto-compose effect rebuild the prompt from fresh fields.
      setPromptManuallyEdited(false);
    } catch (err) {
      setFormError(getErrorMessage(err, 'Failed to generate the persona profile.'));
    }
  };

  const missingFields = useMemo(() => {
    const missing: string[] = [];
    for (const field of segmentFields) {
      const value = field.key === 'name' ? name : traitValues[field.key];
      if (!isFieldFilled(value)) missing.push(labelFor(field.labelKey));
    }
    return missing;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segmentFields, name, traitValues, t]);

  const splitList = (value: string) => value.split(',').map((item) => item.trim()).filter(Boolean);

  const buildPayload = () => {
    const context = {
      newsQuery: newsQuery.trim() || undefined,
      aliases: splitList(newsAliases),
      topics: splitList(newsTopics),
      locale: newsLocale.trim() || undefined,
    };

    const finalPrompt = systemPrompt.trim() || composeSystemPrompt(segment, name, buildTraits(), labelFor);

    return {
      name: name.trim(),
      description: description.trim(),
      systemPrompt: finalPrompt,
      avatar: avatarUrl.trim() || undefined,
      model: model || undefined,
      temperature: temperature ? parseFloat(temperature) : undefined,
      newsEnabled,
      traits: buildTraits(),
      context,
    };
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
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
    <Card className="rounded-[10px] bg-background" style={formVarsStyle}>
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

          {/* Segment selector */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">{t('persona.form.segment')}</label>
            {/* Selected button uses border-transparent so inline borderColor
                can paint the segment color at the same 1px width as the
                unselected border-border. */}
            <div className="grid grid-cols-2 gap-2">
              {(['B2C', 'B2B'] as const).map((seg) => {
                const isSelected = segment === seg;
                return (
                  <button
                    key={seg}
                    type="button"
                    onClick={() => setSegment(seg)}
                    aria-pressed={isSelected}
                    className={cn(
                      'rounded-sm border px-3 py-2 text-sm font-medium transition-colors',
                      isSelected
                        ? 'border-transparent'
                        : 'border-border text-muted-foreground hover:text-foreground',
                    )}
                    style={isSelected && theme
                      ? { backgroundColor: theme.soft16, borderColor: theme.solid, color: theme.solid }
                      : undefined}
                  >
                    {t(`persona.form.segment${seg}`)}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">{t('persona.form.segmentHint')}</p>
          </div>

          {/* Auto-generate from target audience */}
          <div className="rounded-sm border border-border p-4 space-y-3">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <span className="text-sm font-medium">{t('persona.form.autoGenerate')}</span>
            </div>
            <textarea
              value={promptDesc}
              onChange={(e) => setPromptDesc(e.target.value)}
              placeholder={t('persona.form.generateProfileDesc')}
              rows={3}
              className="flex w-full rounded-sm border border-input bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-y"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={handleGenerate}
              disabled={generating || !promptDesc.trim()}
              style={theme
                ? { backgroundColor: theme.soft16, color: theme.solid, borderColor: theme.soft16 }
                : undefined}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {generating ? t('persona.form.generating') : t('persona.form.generateProfileBtn')}
            </Button>
          </div>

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

          {/* Structured segment fields */}
          <div
            className="rounded-sm border border-border p-4 space-y-3"
            style={theme ? { borderLeftColor: theme.solid, borderLeftWidth: 2 } : undefined}
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                {theme && (
                  <span
                    aria-hidden
                    className="inline-block h-2 w-2 rounded-full"
                    style={{ backgroundColor: theme.solid }}
                  />
                )}
                {t(segment === 'B2B' ? 'persona.form.b2bProfile' : 'persona.form.b2cProfile')}
              </span>
              {missingFields.length > 0 && (
                <span className="text-xs text-amber-600 dark:text-amber-500">
                  {t('persona.form.missingCount', { count: missingFields.length })}
                </span>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {segmentFields.map((field) => {
                if (field.key === 'name') return null;
                const value = traitValues[field.key] ?? '';
                const isWide = field.type === 'textarea';
                return (
                  <div
                    key={field.key}
                    className={cn('space-y-1.5', isWide && 'md:col-span-2')}
                  >
                    <label className="text-sm font-medium">
                      {labelFor(field.labelKey)}
                      <span className="text-destructive"> *</span>
                    </label>
                    {field.type === 'gender' ? (
                      <select
                        value={value}
                        onChange={(e) => setTrait(field.key, e.target.value)}
                        className="flex w-full rounded-sm border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      >
                        <option value="">{t('persona.form.selectPlaceholder')}</option>
                        <option value="male">{t('persona.form.genderMale')}</option>
                        <option value="female">{t('persona.form.genderFemale')}</option>
                        <option value="unisex">{t('persona.form.genderUnisex')}</option>
                      </select>
                    ) : field.type === 'textarea' ? (
                      <textarea
                        value={value}
                        onChange={(e) => setTrait(field.key, e.target.value)}
                        rows={3}
                        className="flex w-full rounded-sm border border-input bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-y"
                      />
                    ) : (
                      <Input
                        type={field.type === 'number' ? 'number' : 'text'}
                        value={value}
                        onChange={(e) => setTrait(field.key, e.target.value)}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* System prompt */}
          {showSystemPrompt !== false && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium">{t('persona.form.systemPrompt')}</label>
              {promptManuallyEdited && (
                <button
                  type="button"
                  onClick={() => {
                    setPromptManuallyEdited(false);
                    setSystemPrompt(composeSystemPrompt(segment, name, buildTraits(), labelFor));
                  }}
                  className="text-xs hover:underline"
                  style={theme ? { color: theme.solid } : undefined}
                >
                  {t('persona.form.recomposePrompt')}
                </button>
              )}
            </div>
            <textarea
              value={systemPrompt}
              onChange={(e) => {
                setSystemPrompt(e.target.value);
                setPromptManuallyEdited(true);
              }}
              placeholder={t('persona.form.systemPromptPlaceholder')}
              rows={6}
              className="flex w-full rounded-sm border border-input bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 resize-y min-h-[120px]"
            />
            <p className="text-xs text-muted-foreground">{t('persona.form.systemPromptAutoHint')}</p>
          </div>
          )}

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
                      style={theme ? { accentColor: theme.solid } : undefined}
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
          <Button
            type="submit"
            disabled={saving || !name.trim()}
            style={theme
              ? { backgroundColor: theme.solid, borderColor: theme.solid, color: '#fff' }
              : undefined}
          >
            {saving ? t('persona.form.saving') : editing ? t('persona.form.update') : t('persona.form.createBtn')}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
