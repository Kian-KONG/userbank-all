import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Persona, CreatePersonaRequest, UpdatePersonaRequest } from '../../../types/persona';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../../../components/ui/card';

interface Props {
  editing?: Persona | null;
  onSave: (req: CreatePersonaRequest) => Promise<void>;
  onUpdate: (id: string, req: UpdatePersonaRequest) => Promise<void>;
  onCancel: () => void;
}

export function PersonaForm({ editing, onSave, onUpdate, onCancel }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState(editing?.name ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [systemPrompt, setSystemPrompt] = useState(editing?.systemPrompt ?? '');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !systemPrompt.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await onUpdate(editing.id, {
          name: name.trim(),
          description: description.trim(),
          systemPrompt: systemPrompt.trim(),
        });
      } else {
        await onSave({
          name: name.trim(),
          description: description.trim(),
          systemPrompt: systemPrompt.trim(),
        });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <form onSubmit={handleSubmit}>
        <CardHeader>
          <CardTitle>{editing ? t('persona.form.edit') : t('persona.form.create')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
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
        </CardContent>
        <CardFooter className="flex justify-end gap-2">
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
