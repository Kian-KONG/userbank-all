import { useState, useRef, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Persona, CreatePersonaRequest, UpdatePersonaRequest } from '../../../types/persona';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Avatar, AvatarImage, AvatarFallback } from '../../../components/ui/avatar';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../../../components/ui/card';
import { ChevronDown, Upload } from 'lucide-react';
import { avatarColor, avatarInitials } from '../../../lib/avatar-utils';
import { cn } from '../../../lib/utils';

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
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const displayAvatar = editing?.avatar || avatarUrl || undefined;
  const color = avatarColor(name || '?');
  const initials = avatarInitials(name || '?');

  const buildPayload = () => ({
    name: name.trim(),
    description: description.trim(),
    systemPrompt: systemPrompt.trim(),
    avatar: avatarUrl.trim() || undefined,
    model: model || undefined,
    temperature: temperature ? parseFloat(temperature) : undefined,
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !systemPrompt.trim()) return;
    setSaving(true);
    try {
      const payload = buildPayload();
      if (editing) {
        await onUpdate(editing.id, payload);
      } else {
        await onSave(payload);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editing) return;

    setAvatarUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '';
      const res = await fetch(`${baseUrl}/personas/${editing.id}/avatar`, {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Upload failed (${res.status}): ${text}`);
      }
      const data = await res.json();
      setAvatarUrl(data.avatar);
      await onUpdate(editing.id, { avatar: data.avatar });
    } catch (err) {
      console.error('Avatar upload failed:', err);
    } finally {
      setAvatarUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <Card>
      <form onSubmit={handleSubmit}>
        <CardHeader>
          <CardTitle>{editing ? t('persona.form.edit') : t('persona.form.create')}</CardTitle>
        </CardHeader>
        <CardContent className={children ? 'space-y-4 pb-4' : 'space-y-4'}>

          <div className="flex items-start gap-4">
            <div className="flex flex-col items-center gap-2 shrink-0">
              <Avatar className="h-16 w-16 ring-2 ring-border">
                {displayAvatar ? (
                  <AvatarImage src={displayAvatar} alt={name} />
                ) : null}
                <AvatarFallback className="text-lg" style={{ backgroundColor: color, color: '#fff' }}>
                  {initials}
                </AvatarFallback>
              </Avatar>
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
              className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 resize-y min-h-[100px]"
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
                    className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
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
