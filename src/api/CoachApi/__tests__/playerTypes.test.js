import test from 'node:test';
import assert from 'node:assert/strict';
import { initialSelection } from '../playerTypes.js';

test('unconfirmed coaches start from the suggestions', () => {
  assert.deepEqual(initialSelection({ confirmed_at: null, types: [], suggested: ['beginners', 'juniors'] }), [
    'beginners',
    'juniors'
  ]);
});

test('confirmed coaches start from what they saved, even an empty list', () => {
  assert.deepEqual(initialSelection({ confirmed_at: '2026-12-09T00:00:00Z', types: [], suggested: ['beginners'] }), []);
  assert.deepEqual(initialSelection({ confirmed_at: '2026-12-09T00:00:00Z', types: ['seniors'], suggested: [] }), ['seniors']);
});

test('missing data starts empty', () => {
  assert.deepEqual(initialSelection(null), []);
});
