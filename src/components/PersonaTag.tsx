import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export const PERSONA_TAG_CLASS =
  'inline-block max-w-full rounded-[12px] bg-[#def2f1] px-2.5 py-0.5 text-[14px] leading-snug text-[#43464a] break-words';

interface PersonaTagProps {
  children: ReactNode;
  className?: string;
  title?: string;
}

export function PersonaTag({ children, className, title }: PersonaTagProps) {
  return (
    <span className={cn(PERSONA_TAG_CLASS, className)} title={title}>
      {children}
    </span>
  );
}
