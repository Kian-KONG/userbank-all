import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Persona } from '../../../types/persona';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../../../components/ui/card';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '../../../components/ui/avatar';
import { Trash2, X } from 'lucide-react';
import { avatarColor, avatarInitials } from '../../../lib/avatar-utils';

interface Props {
  persona: Persona;
  onClick: () => void;
  onDelete: (id: string) => void;
}

export function PersonaCard({ persona, onClick, onDelete }: Props) {
  const { t } = useTranslation();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const color = avatarColor(persona.name);
  const initials = avatarInitials(persona.name);

  const traits = persona.traits;
  const traitBadges: string[] = [];
  if (traits?.style) traitBadges.push(traits.style);
  if (traits?.expertise?.length) {
    traits.expertise.slice(0, 2).forEach((e) => traitBadges.push(e));
  }

  return (
    <Card
      className="flex flex-col cursor-pointer hover:shadow-md transition-shadow"
      onClick={confirmDelete ? undefined : onClick}
    >
      <CardHeader className="pb-3">
        <div className="flex items-start gap-3">
          <Avatar className="h-12 w-12 shrink-0 ring-2 ring-border" style={{ '--tw-ring-color': color } as React.CSSProperties}>
            {persona.avatar ? (
              <AvatarImage src={persona.avatar} alt={persona.name} />
            ) : null}
            <AvatarFallback style={{ backgroundColor: color, color: '#fff' }}>
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <CardTitle className="truncate">{persona.name}</CardTitle>
            <CardDescription className="mt-1 line-clamp-2">
              {persona.description || (traits?.identity ? traits.identity : '')}
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex-1 pb-3">
        {traitBadges.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-2">
            {traitBadges.map((b, i) => (
              <Badge key={i} variant="secondary" className="text-xs capitalize">{b}</Badge>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground line-clamp-3 whitespace-pre-wrap">
          {persona.systemPrompt}
        </p>
      </CardContent>

      <CardFooter className="flex items-center justify-between pt-3 border-t border-border">
        <Badge variant="secondary" className="text-xs">
          {t('persona.card.updated', { date: new Date(persona.updatedAt).toLocaleDateString() })}
        </Badge>

        {confirmDelete ? (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <span className="text-xs text-destructive font-medium">
              {t('persona.card.deleteConfirm', { name: persona.name })}
            </span>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => { onDelete(persona.id); setConfirmDelete(false); }}
            >
              {t('persona.card.deleteConfirmBtn')}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setConfirmDelete(false)}
              aria-label={t('persona.card.cancelDelete')}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <Button
            variant="ghost"
            size="icon"
            onClick={(e) => { e.stopPropagation(); setConfirmDelete(true); }}
            aria-label={t('persona.card.deleteAria', { name: persona.name })}
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
