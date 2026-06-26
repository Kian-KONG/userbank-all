import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

const components: Partial<Components> = {
  pre: ({ children }) => (
    <pre className="markdown-pre">{children}</pre>
  ),
  code: ({ className, children, ...props }) => {
    const isInline = !className;
    if (isInline) {
      return (
        <code className="markdown-code-inline" {...props}>
          {children}
        </code>
      );
    }
    const lang = className?.replace('language-', '');
    return (
      <div className="markdown-code-block">
        {lang && <div className="markdown-code-lang">{lang}</div>}
        <code className={className} {...props}>
          {children}
        </code>
      </div>
    );
  },
  table: ({ children }) => (
    <div className="markdown-table-wrapper">
      <table className="markdown-table">{children}</table>
    </div>
  ),
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="markdown-link">
      {children}
    </a>
  ),
  ul: ({ children }) => <ul className="markdown-list">{children}</ul>,
  ol: ({ children }) => <ol className="markdown-list">{children}</ol>,
  blockquote: ({ children }) => (
    <blockquote className="markdown-blockquote">{children}</blockquote>
  ),
  h1: ({ children }) => <h3 className="markdown-h">{children}</h3>,
  h2: ({ children }) => <h3 className="markdown-h">{children}</h3>,
  h3: ({ children }) => <h3 className="markdown-h">{children}</h3>,
};

interface Props {
  content: string;
  components?: Partial<Components>;
}

export function Markdown({ content, components: extraComponents }: Props) {
  return (
    <div className="markdown-body">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ ...components, ...extraComponents }}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
