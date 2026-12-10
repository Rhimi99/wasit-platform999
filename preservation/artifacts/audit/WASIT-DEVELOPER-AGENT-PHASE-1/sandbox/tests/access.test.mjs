import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canEditEntity, canReadEntity } from '../src/access.mjs';

test('staff may edit any entity', () => {
  assert.equal(canEditEntity({ id: 'u1', role: 'ADMIN' }, { ownerId: 'someone' }), true);
});

test('missing user or entity is refused', () => {
  assert.equal(canEditEntity(null, { ownerId: 'x' }), false);
  assert.equal(canEditEntity({ id: 'u1', role: 'MERCHANT' }, null), false);
});

test('entities without an owner are not editable', () => {
  assert.equal(canEditEntity({ id: 'u1', role: 'MERCHANT' }, { ownerId: null }), false);
});

test('public entities are readable', () => {
  assert.equal(canReadEntity({ id: 'u1', role: 'CUSTOMER' }, { ownerId: 'x', public: true }), true);
});
