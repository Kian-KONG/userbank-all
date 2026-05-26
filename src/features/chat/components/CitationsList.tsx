import { useTranslation } from 'react-i18next';
import type { Citation } from "../../../types/chat";

interface Props {
  citations: Citation[];
}

export function CitationsList({ citations }: Props) {
  const { t } = useTranslation();

  if (citations.length === 0) return null;

  return (
    <footer className="mt-2.5 border-t border-border pt-2.5">
      <h4 className="mb-1.5 text-xs font-semibold text-muted-foreground">
        {t('chat.sources')}
      </h4>
      <ul className="flex list-none flex-col gap-1.5">
        {citations.map((c) => (
          <li key={c.id}>
            {c.url ? (
              <a
                href={c.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-primary no-underline hover:underline"
              >
                {c.title}
                {c.chunkIndex != null && <span className="text-muted-foreground"> · #{c.chunkIndex}</span>}
              </a>
            ) : (
              <span className="text-sm text-foreground">
                {c.title}
                {c.chunkIndex != null && <span className="text-muted-foreground"> · #{c.chunkIndex}</span>}
              </span>
            )}
            {c.snippet && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {c.snippet}
              </p>
            )}
          </li>
        ))}
      </ul>
    </footer>
  );
}
