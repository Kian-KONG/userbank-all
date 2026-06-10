import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRequestedPersonaIds,
  requiredSegmentForStyle,
  validatePersonaSegment,
} from '../../src/modules/chat/chat-request.js';

describe('parseRequestedPersonaIds', () => {
  it('prefers personaIds array', () => {
    assert.deepEqual(
      parseRequestedPersonaIds({ personaIds: ['a', 'b'], personaId: 'c' }),
      ['a', 'b'],
    );
  });

  it('falls back to single personaId', () => {
    assert.deepEqual(parseRequestedPersonaIds({ personaId: 'solo' }), ['solo']);
  });

  it('returns empty when missing', () => {
    assert.deepEqual(parseRequestedPersonaIds({}), []);
  });
});

describe('requiredSegmentForStyle', () => {
  it('maps interview styles to segments', () => {
    assert.equal(requiredSegmentForStyle('interview_b2b'), 'B2B');
    assert.equal(requiredSegmentForStyle('interview_b2c'), 'B2C');
    assert.equal(requiredSegmentForStyle(undefined), null);
  });
});

describe('validatePersonaSegment', () => {
  it('allows missing segment', () => {
    assert.equal(validatePersonaSegment(undefined, 'B2B'), true);
  });

  it('rejects mismatched segment', () => {
    assert.equal(validatePersonaSegment('B2C', 'B2B'), false);
    assert.equal(validatePersonaSegment('B2B', 'B2B'), true);
  });
});
