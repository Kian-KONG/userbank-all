import assert from 'node:assert/strict';
import test from 'node:test';
import { formatSurveyTable } from '../../src/modules/chat/context-builder.js';

test('formatSurveyTable renders TSV and empty state', () => {
  const filled = formatSurveyTable({
    sql: "SELECT option, value FROM survey WHERE country = 'Japan' LIMIT 50",
    columns: ['option', 'value'],
    rows: [['25-34', 0.079]],
  });
  assert.match(filled, /<survey_table/);
  assert.match(filled, /25-34\t0.079/);
  assert.match(filled, /report as percent/);

  const empty = formatSurveyTable({ sql: 'SELECT 1', columns: [], rows: [] });
  assert.match(empty, /No matching survey rows/);

  const generic = formatSurveyTable({
    sql: "SELECT Region, Units FROM survey WHERE Region = 'EU' LIMIT 50",
    columns: ['Region', 'Units'],
    rows: [['EU', 10]],
  }, 'generic');
  assert.match(generic, /kind="generic"/);
  assert.match(generic, /Do not invent numbers/);
});
