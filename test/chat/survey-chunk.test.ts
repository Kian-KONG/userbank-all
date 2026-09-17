import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isGenericTableChunk, isSurveyChunk } from '../../src/modules/chat/chat.service.js';
import type { RagChunk } from '../../src/modules/rag/rag.client.js';

function chunk(partial: Partial<RagChunk>): RagChunk {
  return {
    chunkId: 'c1',
    documentId: 'ac-end-user-crosstab-4-clusters-2',
    pageNumber: 1,
    text: '',
    score: 0.9,
    ...partial,
  };
}

describe('isSurveyChunk', () => {
  it('matches catalog metadata', () => {
    assert.equal(
      isSurveyChunk(chunk({ metadata: { chunk_type: 'excel_catalog' } })),
      true,
    );
  });

  it('matches crosstab sheet_kind', () => {
    assert.equal(
      isSurveyChunk(chunk({ metadata: { sheet_kind: 'crosstab' } })),
      true,
    );
  });

  it('matches Survey catalog prefix when metadata was dropped at index', () => {
    assert.equal(
      isSurveyChunk(chunk({
        text: 'Survey catalog | AC End-User Crosstab 4 Clusters (2).xlsx\nQuestion: What age group do you fall under?',
      })),
      true,
    );
  });

  it('does not match slide evidence chunks', () => {
    assert.equal(
      isSurveyChunk(chunk({
        filename: 'report.pptm',
        text: '[Slide 57 | Disputed Functions Analysis | evidence]\nBased on the visual analysis',
      })),
      false,
    );
  });

  it('does not treat generic spreadsheet catalog as survey', () => {
    assert.equal(
      isSurveyChunk(chunk({
        metadata: { chunk_type: 'excel_schema', table_kind: 'generic' },
        text: 'Table catalog | sales.xlsx\nSheet: Sales',
      })),
      false,
    );
    assert.equal(
      isGenericTableChunk(chunk({
        metadata: { chunk_type: 'excel_schema', table_kind: 'generic' },
        text: 'Table catalog | sales.xlsx\nSheet: Sales',
      })),
      true,
    );
  });
});
