import assert from 'node:assert/strict';
import test from 'node:test';

import { isStockedString, restringOrderErrorMessage } from './restringOrderErrors.js';

test('an out-of-stock string gets a plain sentence', () => {
  assert.equal(restringOrderErrorMessage(new Error('string_not_stocked'), 'x'), 'That string just went out of stock. Pick another.');
  assert.equal(restringOrderErrorMessage(Object.assign(new Error('Bad Request'), { body: { detail: 'string_not_stocked' } }), 'x'), 'That string just went out of stock. Pick another.');
});

test('other errors keep their message, or the fallback', () => {
  assert.equal(restringOrderErrorMessage(new Error('Network down'), 'x'), 'Network down');
  assert.equal(restringOrderErrorMessage(null, 'Unable to send order.'), 'Unable to send order.');
});

test('only strings the shop has in stock are offered for it to supply', () => {
  assert.equal(isStockedString({ id: 1, in_stock: true }), true);
  assert.equal(isStockedString({ id: 2, in_stock: false }), false);
  assert.equal(isStockedString({ id: 3 }), true);
});
