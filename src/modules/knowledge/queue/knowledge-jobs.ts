import { getQueue } from '../../../plugins/queue.js';

const KNOWLEDGE_JOB_NAMES = [
  'knowledge-index-text',
  'knowledge-index-image',
  'knowledge-index-image-document',
] as const;

const KNOWLEDGE_INDEX_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential' as const, delay: 2000 },
};

export async function cancelKnowledgeJobs(documentId: string): Promise<void> {
  const queue = getQueue('knowledge');
  const states = ['waiting', 'delayed', 'active', 'paused'] as const;

  for (const state of states) {
    const jobs = await queue.getJobs([state]);
    for (const job of jobs) {
      if (!KNOWLEDGE_JOB_NAMES.includes(job.name as typeof KNOWLEDGE_JOB_NAMES[number])) continue;
      const data = job.data as { documentId?: string };
      if (data.documentId === documentId) {
        await job.remove().catch(() => {});
      }
    }
  }
}

export async function enqueueImageIndexJob(
  documentId: string,
  groupId: string,
  pageCount: number,
): Promise<void> {
  await getQueue('knowledge').add('knowledge-index-image', {
    documentId,
    groupId,
    pageCount,
  }, KNOWLEDGE_INDEX_JOB_OPTIONS);
}

export async function enqueueImageDocumentJob(params: {
  documentId: string;
  groupId: string;
  format: 'pdf' | 'pptx';
  filePath?: string;
  useStoredSource?: boolean;
}): Promise<void> {
  await getQueue('knowledge').add('knowledge-index-image-document', params, KNOWLEDGE_INDEX_JOB_OPTIONS);
}

export { KNOWLEDGE_INDEX_JOB_OPTIONS };
