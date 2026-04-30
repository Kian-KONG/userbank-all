import type { Citation } from '../../../types/chat';

interface Props {
  citations: Citation[];
}

export function CitationsList({ citations }: Props) {
  if (citations.length === 0) return null;

  return (
    <footer className="citations">
      <h4 className="citations__title">Sources</h4>
      <ul className="citations__list">
        {citations.map((c) => (
          <li key={c.id} className="citations__item">
            <a href={c.url} target="_blank" rel="noopener noreferrer">
              {c.title || c.url}
            </a>
            {c.snippet && <p className="citations__snippet">{c.snippet}</p>}
          </li>
        ))}
      </ul>
    </footer>
  );
}
