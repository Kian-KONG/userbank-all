import {
  Children,
  cloneElement,
  isValidElement,
  type ReactNode,
} from 'react';
import { CitationIndexMark } from '../components/CitationIndexMark';

const CITE_RE = /\[(\d{1,2})\]|【(\d{1,2})】/g;
const SKIP_TAGS = new Set(['code', 'pre', 'a']);

export function splitCitationText(
  text: string,
  maxIndex: number,
  onCiteClick?: (index: number) => void,
  activeIndex?: number | null,
): ReactNode {
  if (maxIndex < 1 || !text) return text;

  const nodes: ReactNode[] = [];
  let last = 0;
  const re = new RegExp(CITE_RE.source, 'g');

  for (const match of text.matchAll(re)) {
    const n = Number(match[1] ?? match[2]);
    if (!Number.isInteger(n) || n < 1 || n > maxIndex) continue;
    const start = match.index ?? 0;
    if (start > last) nodes.push(text.slice(last, start));
    nodes.push(
      <CitationIndexMark
        key={`cite-${start}-${n}`}
        index={n}
        label={`${n}`}
        variant="inline"
        active={activeIndex === n}
        onClick={() => onCiteClick?.(n)}
      />,
    );
    last = start + match[0].length;
  }

  if (last === 0) return text;
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export function renderCiteChildren(
  children: ReactNode,
  maxIndex: number,
  onCiteClick?: (index: number) => void,
  activeIndex?: number | null,
): ReactNode {
  if (maxIndex < 1) return children;

  return Children.map(children, (child, i) => {
    if (typeof child === 'string' || typeof child === 'number') {
      return (
        <span key={i}>
          {splitCitationText(String(child), maxIndex, onCiteClick, activeIndex)}
        </span>
      );
    }
    if (!isValidElement<{ children?: ReactNode; className?: string }>(child)) {
      return child;
    }
    const typeName =
      typeof child.type === 'string'
        ? child.type
        : (child.type as { displayName?: string; name?: string }).displayName
          ?? (child.type as { name?: string }).name
          ?? '';
    if (SKIP_TAGS.has(typeName.toLowerCase())) return child;
    if (typeof child.props.className === 'string' && child.props.className.includes('markdown-code')) {
      return child;
    }
    if (child.props.children == null) return child;
    return cloneElement(
      child,
      undefined,
      renderCiteChildren(child.props.children, maxIndex, onCiteClick, activeIndex),
    );
  });
}
