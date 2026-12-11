import test from 'node:test';
import assert from 'node:assert/strict';

import { earnsLine, invoiceDetailsErrorText, money, monthLabel, partyLines, periodRange, statusLabel, totalsTiles, unknownNote } from '../revenue.js';

test('money: dollars and cents, a real minus for refunds, a dash when unknown', () => {
  assert.equal(money(123450), '$1,234.50');
  assert.equal(money(-10400), '−$104.00');
  assert.equal(money(0), '$0.00');
  assert.equal(money(null), '—');
  assert.equal(money(undefined), '—');
});

test('periods: whole months and years, the API’s inclusive days', () => {
  const now = new Date(2026, 11, 11, 15, 0, 0);
  assert.deepEqual(periodRange('this_month', now), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(periodRange('last_month', now), { from: '2026-11-01', to: '2026-11-30' });
  assert.deepEqual(periodRange('this_year', now), { from: '2026-01-01', to: '2026-12-31' });
  assert.deepEqual(periodRange('last_year', now), { from: '2025-01-01', to: '2025-12-31' });
  assert.deepEqual(periodRange('last_month', new Date(2027, 0, 5)), { from: '2026-12-01', to: '2026-12-31' });
  assert.equal(monthLabel('2026-12'), 'December 2026');
});

test('what the coach earned, in words; nothing guessed', () => {
  assert.equal(earnsLine({ kind: 'card', earns_cents: 10000, status: 'paid' }), 'You earned $100.00');
  assert.equal(earnsLine({ kind: 'shop_order', earns_cents: 2150, status: 'paid' }), 'Commission $21.50');
  assert.equal(earnsLine({ kind: 'card', earns_cents: null, status: 'paid' }), 'Earnings not recorded');
  assert.equal(earnsLine({ kind: 'card', earns_cents: 0, status: 'refunded' }), 'You earned $0.00');
  assert.equal(earnsLine({ kind: 'refund', earns_cents: null, status: 'refund' }), null);
  assert.equal(statusLabel('paid'), null);
  assert.equal(statusLabel('refunded'), 'Refunded');
});

test('totals and the unknown-earnings note', () => {
  const totals = { paid_cents: 77150, fees_cents: 2150, earns_cents: 74150, commission_cents: 2150, earns_unknown: 1 };
  assert.deepEqual(totalsTiles(totals).map((tile) => [tile.label, tile.value]), [
    ['Players paid you', '$771.50'], ['Fees', '$21.50'], ['You earned', '$741.50'], ['Incl. shop commission', '$21.50'],
  ]);
  assert.equal(totalsTiles({ ...totals, commission_cents: 0 }).length, 3);
  assert.equal(unknownNote(totals), "1 older payment doesn't have earnings recorded, so “You earned” leaves it out.");
  assert.equal(unknownNote({ earns_unknown: 3 }), "3 older payments don't have earnings recorded, so “You earned” leaves them out.");
  assert.equal(unknownNote({ earns_unknown: 0 }), null);
});

test('an invoice party, line by line', () => {
  assert.deepEqual(partyLines({ name: 'Stan Monahan Tennis LLC', contact: 'Stan Monahan', address: '1 Court St\nLos Angeles, CA', tax_id: '12-3456789', email: 'stan@example.com', phone: null }), [
    'Stan Monahan', '1 Court St', 'Los Angeles, CA', 'Tax ID 12-3456789', 'stan@example.com',
  ]);
  assert.deepEqual(partyLines(null), []);
});

test('a refused invoice-details save, in words', () => {
  assert.equal(invoiceDetailsErrorText({ body: { error: 'invoice_detail_too_long', field: 'tax_id', max: 40 } }), 'Tax ID can be at most 40 characters.');
  assert.equal(invoiceDetailsErrorText(new Error('Failed to fetch')), 'Couldn’t save your invoice details. Try again.');
});
