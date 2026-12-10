import { test } from 'node:test';
import assert from 'node:assert/strict';
import { invoiceTotal, lineTotal } from '../src/invoice.mjs';

test('computes a single line', () => {
  assert.equal(lineTotal({ qty: 2, unitPrice: 10, taxRate: 0 }), 20);
});

test('rejects a non-positive quantity', () => {
  assert.throws(() => lineTotal({ qty: 0, unitPrice: 10 }), RangeError);
});

test('totals a two-line invoice', () => {
  const total = invoiceTotal([
    { qty: 2, unitPrice: 10, taxRate: 0.19 },
    { qty: 1, unitPrice: 5, taxRate: 0 },
  ]);
  assert.ok(total > 28 && total < 29);
});
