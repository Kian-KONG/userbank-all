import { useTranslation } from 'react-i18next';
import type { Persona } from '../../../types/persona';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../../../components/ui/card';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Pencil, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  persona: Persona;
  onEdit: (persona: Persona) => void;
  onDelete: (id: string) => void;
  selected?: boolean;
}

export function PersonaCard({ persona, onEdit, onDelete, selected }: Props) {
  const { t } = useTranslation();

  return (
    <Card className={cn('flex flex-col transition-colors', selected && 'ring-2 ring-ring')}>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <CardTitle className="truncate">{persona.name}</CardTitle>
            <CardDescription className="mt-1 line-clamp-2">
              {persona.description}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex-1 pb-3">
        <p className="text-xs text-muted-foreground line-clamp-4 whitespace-pre-wrap">
          {persona.systemPrompt}
        </p>
      </CardContent>
      <CardFooter className="flex items-center justify-between pt-3 border-t border-border">
        <Badge variant="secondary" className="text-xs">
          {t('persona.card.updated', { date: new Date(persona.updatedAt).toLocaleDateString() })}
        </Badge>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onEdit(persona)}
            aria-label={t('persona.card.editAria', { name: persona.name })}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onDelete(persona.id)}
            aria-label={t('persona.card.deleteAria', { name: persona.name })}
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}
