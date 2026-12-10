import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paginate, normalisePageSize } from '../src/pagination.mjs';

test('normalises an invalid page size', () => {
  assert.equal(normalisePageSize(0), 20);
  assert.equal(normalisePageSize(1000), 100);
});

test('page 1 returns a page of the requested size', () => {
  const out = paginate([1, 2, 3, 4, 5], 1, 2);
  assert.equal(out.items.length, 2);
  assert.equal(out.page, 1);
  assert.equal(out.total, 5);
  assert.equal(out.totalPages, 3);
});
