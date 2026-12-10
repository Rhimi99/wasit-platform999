import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTerminal, setOrderStatus } from '../src/order-state.mjs';

test('accepts a known transition', () => {
  assert.equal(setOrderStatus('PENDING', 'CONFIRMED'), 'CONFIRMED');
});

test('rejects an unknown status', () => {
  assert.throws(() => setOrderStatus('PENDING', 'TELEPORTED'), /invalid status/);
});

test('knows terminal states', () => {
  assert.equal(isTerminal('COMPLETED'), true);
  assert.equal(isTerminal('SHIPPED'), false);
});
