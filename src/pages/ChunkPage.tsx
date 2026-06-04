import { useEffect, useState, useRef, useCallback, type KeyboardEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { knowledgeClient } from '@/services/knowledge-client';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { Button } from '@/components/ui/button';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import type { DocumentChunk } from '@/types/knowledge';

export function ChunkPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [filename, setFilename] = useState('');
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [pageLoading, setPageLoading] = useState(false);

  const loadPage = useCallback(async (p: number) => {
    if (!id) return;
    setPageLoading(true);
    try {
      const res = await knowledgeClient.getChunks(id, p, 10);
      setChunks(res.chunks);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      setPage(res.page);
    } finally {
      setPageLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    loadPage(1)
      .catch(() => {})
      .finally(() => setLoading(false));
    knowledgeClient.list().then(res => {
      const doc = res.files.find(f => f.id === id);
      if (doc) setFilename(doc.name);
    }).catch(() => {});
  }, [id, loadPage]);

  const goTo = (p: number) => {
    if (p < 1 || p > totalPages) return;
    loadPage(p);
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-[1120px] px-4 py-6 h-full flex items-center justify-center">
        <LoadingSpinner />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1120px] px-4 py-6 h-full flex flex-col">
      <div className="shrink-0 mb-6">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors mb-2"
        >
          <ArrowLeft className="h-3 w-3" />
          {t('knowledge.backToList')}
        </button>
        <h1 className="text-[1.25rem] font-bold truncate">{filename}</h1>
        <p className="text-sm text-muted-foreground mt-1">{t('knowledge.chunkCount', { count: total })}</p>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-none space-y-3">
        {pageLoading ? (
          <div className="flex justify-center py-12"><LoadingSpinner /></div>
        ) : (
          chunks.map((chunk) => (
            <ChunkRow
              key={chunk.index}
              docId={id!}
              chunk={chunk}
              onUpdate={(c) => setChunks(prev => prev.map(x => x.index === c.index ? c : x))}
            />
          ))
        )}
      </div>

      {totalPages > 1 && (
        <div className="shrink-0 py-3 flex items-center justify-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={page <= 1 || pageLoading}
            onClick={() => goTo(page - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm text-muted-foreground">
            {t('knowledge.pageOf', { page, total: totalPages })}
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={page >= totalPages || pageLoading}
            onClick={() => goTo(page + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </main>
  );
}

function ChunkRow({ docId, chunk, onUpdate }: { docId: string; chunk: DocumentChunk; onUpdate: (c: DocumentChunk) => void }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState(chunk.content);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setContent(chunk.content);
  }, [chunk.content]);

  useEffect(() => {
    if (editing) textareaRef.current?.focus();
  }, [editing]);

  const doSave = async () => {
    const trimmed = content.trim();
    if (!trimmed) return;
    try {
      const updated = await knowledgeClient.updateChunk(docId, chunk.index, trimmed);
      onUpdate(updated);
      setEditing(false);
    } catch (err) {
      console.error('Failed to save chunk:', err);
    }
  };

  const doCancel = () => {
    setContent(chunk.content);
    setEditing(false);
  };

  const handleBlur = () => {
    if (content.trim() === chunk.content.trim()) {
      setEditing(false);
    } else {
      doSave();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') { e.preventDefault(); doCancel(); }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doSave(); }
  };

  return (
    <div className="rounded-sm border border-border bg-card group">
      <div className="flex items-center justify-between px-4 py-2 border-b border-border/50">
        <span className="text-xs font-medium text-muted-foreground">{t('knowledge.chunkLabel', { index: chunk.index })}</span>
        {editing && (
          <span className="text-[11px] text-muted-foreground">{t('knowledge.editHint')}</span>
        )}
      </div>
      {editing ? (
        <div className="p-4">
          <textarea
            ref={textareaRef}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            rows={Math.max(3, content.split('\n').length + 1)}
            className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm leading-relaxed placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-none"
          />
        </div>
      ) : (
        <p
          className="px-4 py-3 text-sm text-foreground/80 whitespace-pre-wrap leading-relaxed cursor-text hover:bg-accent/30 rounded-b-xl transition-colors select-none"
          onDoubleClick={() => setEditing(true)}
        >
          {chunk.content}
        </p>
      )}
    </div>
  );
}
