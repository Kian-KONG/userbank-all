import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, Trash2, Search, FolderTree, FileText, ChevronRight, ChevronDown, Loader2 } from 'lucide-react';
import { ErrorMessage } from '@/components/ErrorMessage';
import {
  useDeletePersonaDocumentMutation,
  usePersonaDocumentsQuery,
  useUploadPersonaDocumentMutation,
} from '@/features/persona/hooks/usePersonaDocumentQueries';
import { getErrorMessage } from '@/lib/errors';
import type { PersonaDocument, DocTreeNode } from '@/types/persona';
import { cn } from '@/lib/utils';

type ViewMode = 'fulltext' | 'tree';

interface Props {
  personaId: string;
}

export function PersonaDocumentPanel({ personaId }: Props) {
  const { t } = useTranslation();
  const documentsQuery = usePersonaDocumentsQuery(personaId);
  const uploadDocumentMutation = useUploadPersonaDocumentMutation(personaId);
  const deleteDocumentMutation = useDeletePersonaDocumentMutation(personaId);
  const docs = documentsQuery.data ?? [];
  const loading = documentsQuery.isPending;
  const uploading = uploadDocumentMutation.isPending;
  const error = deleteDocumentMutation.error
    ? getErrorMessage(deleteDocumentMutation.error, 'Failed to delete the document.')
    : uploadDocumentMutation.error
      ? getErrorMessage(uploadDocumentMutation.error, 'Failed to upload the document.')
      : documentsQuery.error
        ? getErrorMessage(documentsQuery.error, 'Failed to load persona documents.')
        : null;
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<PersonaDocument | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('fulltext');
  const [searchQuery, setSearchQuery] = useState('');

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadProgress(0);
    try {
      await uploadDocumentMutation.mutateAsync({ file, onProgress: setUploadProgress });
    } catch {
      return;
    } finally {
      setUploadProgress(null);
      e.target.value = '';
    }
  };

  const handleDelete = async (docId: string) => {
    try {
      await deleteDocumentMutation.mutateAsync(docId);
      if (selectedDoc?.id === docId) setSelectedDoc(null);
    } catch {
      return;
    }
  };

  const searchResults = useMemo(() => {
    if (!searchQuery.trim() || !selectedDoc) return null;
    const q = searchQuery.toLowerCase();
    const lines = selectedDoc.content.split('\n');
    const results: { line: number; text: string }[] = [];
    lines.forEach((line, i) => {
      if (line.toLowerCase().includes(q)) {
        results.push({ line: i + 1, text: line.trim().slice(0, 200) });
      }
    });
    return results;
  }, [searchQuery, selectedDoc]);

  return (
    <div>
      <h3 className="text-sm font-medium mb-3">{t('persona.documents')}</h3>

      {error && (
        <div className="mb-3">
          <ErrorMessage message={error} />
        </div>
      )}

      {/* Upload + file list row */}
      <div className="flex items-center gap-2 mb-3">
        <label className={cn(
          'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors',
          'bg-secondary text-secondary-foreground hover:bg-secondary/80',
          uploading && 'opacity-50 pointer-events-none',
        )}>
          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
          {uploading && uploadProgress !== null ? `${Math.round(uploadProgress)}%` : t('persona.uploadDoc')}
          <input type="file" className="hidden" onChange={handleUpload} accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.md,.html" />
        </label>

        {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}

        {docs.map((doc) => (
          <button
            key={doc.id}
            onClick={() => { setSelectedDoc(doc); setSearchQuery(''); }}
            className={cn(
              'group inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs transition-colors',
              selectedDoc?.id === doc.id
                ? 'bg-primary/15 text-primary'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <FileText className="h-3 w-3" />
            <span className="max-w-[120px] truncate">{doc.filename}</span>
            {doc.source !== 'seed' && (
              <button
                onClick={(ev) => { ev.stopPropagation(); handleDelete(doc.id); }}
                className="ml-0.5 p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive transition-all"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </button>
        ))}

        {!loading && docs.length === 0 && (
          <span className="text-xs text-muted-foreground">{t('persona.noDocuments')}</span>
        )}
      </div>

      {/* Document viewer */}
      {selectedDoc && (
        <div className="border border-border rounded-lg overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-sm font-medium truncate">{selectedDoc.filename}</span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setViewMode('fulltext')}
                className={cn('p-1.5 rounded text-xs transition-colors', viewMode === 'fulltext' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground')}
                title={t('persona.fulltext')}
              >
                <Search className="h-3.5 w-3.5" />
              </button>
              {selectedDoc.structure && selectedDoc.structure.length > 0 && (
                <button
                  onClick={() => setViewMode('tree')}
                  className={cn('p-1.5 rounded text-xs transition-colors', viewMode === 'tree' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground')}
                  title={t('persona.tree')}
                >
                  <FolderTree className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {viewMode === 'fulltext' ? (
            <div className="max-h-96 overflow-y-auto">
              {searchQuery.trim() ? (
                <div className="p-3 space-y-1">
                  {searchResults && searchResults.length > 0 ? (
                    searchResults.map((r, i) => (
                      <div key={i} className="text-xs py-1 border-b border-border/50 last:border-0">
                        <span className="text-muted-foreground mr-2">L{r.line}</span>
                        <span>{r.text}</span>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-muted-foreground py-2">{t('persona.noResults')}</p>
                  )}
                </div>
              ) : (
                <pre className="p-3 text-xs leading-relaxed whitespace-pre-wrap font-sans">{selectedDoc.content}</pre>
              )}
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto p-3">
              {selectedDoc.structure && <TreeView nodes={selectedDoc.structure} content={selectedDoc.content} />}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Tree View ──────────────────────────────────────────────────────

function TreeView({ nodes, content }: { nodes: DocTreeNode[]; content: string }) {
  return (
    <ul className="space-y-0.5 text-sm">
      {nodes.map((node) => (
        <TreeNode key={node.anchor} node={node} content={content} />
      ))}
    </ul>
  );
}

function TreeNode({ node, content }: { node: DocTreeNode; content: string }) {
  const [expanded, setExpanded] = useState(node.level <= 2);
  const hasChildren = node.children.length > 0;

  const handleClick = () => {
    if (hasChildren) {
      setExpanded(!expanded);
    }
  };

  return (
    <li>
      <button
        onClick={handleClick}
        className="flex items-center gap-1 w-full text-left py-0.5 hover:text-primary transition-colors"
      >
        {hasChildren ? (
          expanded ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <span className="w-3.5 shrink-0" />
        )}
        <span className={cn('truncate', node.level === 1 && 'font-semibold', node.level === 2 && 'font-medium')}>
          {node.title}
        </span>
      </button>
      {hasChildren && expanded && (
        <ul className="ml-4 space-y-0.5">
          {node.children.map((child) => (
            <TreeNode key={child.anchor} node={child} content={content} />
          ))}
        </ul>
      )}
    </li>
  );
}
