import { useTranslation } from 'react-i18next';
import { useState, type FormEvent } from "react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { SendHorizonal } from "lucide-react";
import type { Persona } from "../../../types/persona";
import { PersonaSelector } from "./PersonaSelector";

interface Props {
  onSend: (content: string) => void;
  disabled?: boolean;
  personas: Persona[];
  selectedPersonaId: string;
  onPersonaChange: (id: string) => void;
}

export function ChatInput({ onSend, disabled, personas, selectedPersonaId, onPersonaChange }: Props) {
  const { t } = useTranslation();
  const [value, setValue] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue("");
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex items-center gap-2 border-t border-border py-3"
    >
      {personas.length > 0 && (
        <PersonaSelector
          personas={personas}
          selectedId={selectedPersonaId}
          onChange={onPersonaChange}
          disabled={disabled}
        />
      )}
      <Input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={t('chat.placeholder')}
        disabled={disabled}
        className="flex-1"
      />
      <Button
        type="submit"
        size="icon"
        disabled={disabled || !value.trim()}
        aria-label={t('chat.send')}
      >
        <SendHorizonal className="h-4 w-4" />
      </Button>
    </form>
  );
}
