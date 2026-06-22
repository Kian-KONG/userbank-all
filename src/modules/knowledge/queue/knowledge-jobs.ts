import { getQueue } from '../../../plugins/queue.js';

const KNOWLEDGE_JOB_NAMES = ['knowledge-index-text', 'knowledge-index-image'] as const;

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
