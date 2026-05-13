import { useTranslation } from 'react-i18next';
import type { Persona } from '../../../types/persona';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../../../components/ui/card';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Trash2 } from 'lucide-react';

interface Props {
  persona: Persona;
  onClick: () => void;
  onDelete: (id: string) => void;
}

export function PersonaCard({ persona, onClick, onDelete }: Props) {
  const { t } = useTranslation();

  return (
    <Card className="flex flex-col cursor-pointer hover:shadow-md transition-shadow" onClick={onClick}>
      <CardHeader className="pb-3">
        <CardTitle className="truncate">{persona.name}</CardTitle>
        <CardDescription className="mt-1 line-clamp-2">
          {persona.description}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex-1 pb-3">
        <p className="text-xs text-muted-foreground line-clamp-3 whitespace-pre-wrap">
          {persona.systemPrompt}
        </p>
      </CardContent>
      <CardFooter className="flex items-center justify-between pt-3 border-t border-border">
        <Badge variant="secondary" className="text-xs">
          {t('persona.card.updated', { date: new Date(persona.updatedAt).toLocaleDateString() })}
        </Badge>
        <Button
          variant="ghost"
          size="icon"
          onClick={(e) => { e.stopPropagation(); onDelete(persona.id); }}
          aria-label={t('persona.card.deleteAria', { name: persona.name })}
        >
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      </CardFooter>
    </Card>
  );
}
