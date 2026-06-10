import type { CSSProperties, ReactNode } from 'react';

import type { InterviewStyle } from '@/lib/interview-style';
import { INTERVIEW_THEME } from '@/lib/interview-style';
import { cn } from '@/lib/utils';

export const PERSONA_TAG_CLASS =
  'inline-block max-w-full rounded-[12px] px-2.5 py-0.5 text-[14px] leading-snug text-[#43464a] break-words';

interface PersonaTagProps {
  children: ReactNode;
  className?: string;
  title?: string;
  audience?: InterviewStyle;
  style?: CSSProperties;
}

export function PersonaTag({ children, className, title, audience, style }: PersonaTagProps) {
  const theme = audience ? INTERVIEW_THEME[audience] : null;

  return (
    <span
      className={cn(PERSONA_TAG_CLASS, className)}
      title={title}
      style={{
        backgroundColor: theme?.soft ?? '#def2f1',
        ...style,
      }}
    >
      {children}
    </span>
  );
}
