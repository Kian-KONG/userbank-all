import { useEffect, useState } from 'react';
import { knowledgeClient } from '../../../services/knowledge-client';
import { Button } from '../../../components/ui/button';
import { LoadingSpinner } from '../../../components/LoadingSpinner';
import type { DocumentChunk } from '../../../types/knowledge';

interface Props {
  docId: string;
}

export function ChunkList({ docId }: Props) {
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editContent, setEditContent] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    knowledgeClient.getChunks(docId)
      .then(setChunks)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [docId]);

  const handleEdit = (chunk: DocumentChunk) => {
    setEditingIndex(chunk.index);
    setEditContent(chunk.content);
  };

  const handleSave = async () => {
    if (editingIndex === null || !editContent.trim()) return;
    setSaving(true);
    try {
      await knowledgeClient.updateChunk(docId, editingIndex, editContent.trim());
      setChunks(prev => prev.map(c => c.index === editingIndex ? { ...c, content: editContent.trim() } : c));
      setEditingIndex(null);
    } catch (err) {
      console.error('Failed to save chunk:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setEditingIndex(null);
    setEditContent('');
  };

  if (loading) return <div className="py-3"><LoadingSpinner /></div>;

  return (
    <div className="space-y-2 pt-1">
      {chunks.map((chunk) => (
        <div key={chunk.index} className="rounded-md border border-border bg-muted/30">
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-border/50">
            <span className="text-xs font-medium text-muted-foreground">
              Chunk #{chunk.index}
            </span>
            {editingIndex !== chunk.index && (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={() => handleEdit(chunk)}
              >
                Edit
              </Button>
            )}
          </div>
          {editingIndex === chunk.index ? (
            <div className="p-3 space-y-2">
              <textarea
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                rows={4}
                className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-xs font-mono placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-y"
              />
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={handleSave} disabled={saving}>
                  {saving ? 'Saving...' : 'Save'}
                </Button>
                <Button size="sm" variant="ghost" onClick={handleCancel}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <p className="px-3 py-2 text-xs text-foreground/80 whitespace-pre-wrap leading-relaxed">
              {chunk.content}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
