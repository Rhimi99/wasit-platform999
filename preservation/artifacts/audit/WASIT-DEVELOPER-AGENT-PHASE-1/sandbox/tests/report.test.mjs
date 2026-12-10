import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReport } from '../src/report.mjs';

test('builds a report from rows', async () => {
  const db = { find: () => [{ amount: 10 }, { amount: 5 }] };
  const out = await buildReport(db, 'r1');
  assert.equal(out.count, 2);
  assert.equal(out.total, 15);
});

test('rejects an empty id', async () => {
  await assert.rejects(() => buildReport({ find: () => [] }, ''), TypeError);
});
