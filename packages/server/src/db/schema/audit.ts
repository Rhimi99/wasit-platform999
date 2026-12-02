import {
  bigint,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    actorId: varchar('actor_id', { length: 36 }),
    /**
     * `USER` (human request) or `SYSTEM` (automated/scheduled execution).
     * Existing rows default to `USER`, so a system run is never mistaken for a
     * human one and vice versa.
     */
    actorType: varchar('actor_type', { length: 16 }).notNull().default('USER'),
    action: varchar('action', { length: 120 }).notNull(),
    entityType: varchar('entity_type', { length: 100 }).notNull(),
    entityId: varchar('entity_id', { length: 36 }),
    before: jsonb('before'),
    after: jsonb('after'),
    ipAddress: varchar('ip_address', { length: 64 }),
    userAgent: text('user_agent'),
    metadata: jsonb('metadata'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    actorIdx: index('audit_logs_actor_idx').on(t.actorId),
    entityIdx: index('audit_logs_entity_idx').on(t.entityType, t.entityId),
    actionIdx: index('audit_logs_action_idx').on(t.action),
    createdIdx: index('audit_logs_created_idx').on(t.createdAt),
  }),
);

export const favorites = pgTable(
  'favorites',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    userId: varchar('user_id', { length: 36 }).notNull(),
    entityType: varchar('entity_type', { length: 40 }).notNull(),
    entityId: varchar('entity_id', { length: 36 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userEntityIdx: index('favorites_user_entity_idx').on(t.userId, t.entityType, t.entityId),
  }),
);

// Saved products/suppliers for buyer lists
export const savedItems = pgTable(
  'saved_items',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    userId: varchar('user_id', { length: 36 }).notNull(),
    itemType: varchar('item_type', { length: 40 }).notNull(),
    itemId: varchar('item_id', { length: 36 }).notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userItemIdx: index('saved_items_user_idx').on(t.userId),
  }),
);

// User search history
export const searchHistory = pgTable(
  'search_history',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    userId: varchar('user_id', { length: 36 }).notNull(),
    query: varchar('query', { length: 400 }).notNull(),
    filters: jsonb('filters'),
    resultsCount: varchar('results_count', { length: 20 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userIdx: index('search_history_user_idx').on(t.userId),
  }),
);
/**
 * Append-only hash chain over `audit_logs`.
 *
 * Rows are written by the `wasit_audit_chain_append` trigger only: the runtime
 * role is granted SELECT and nothing else on this table, and the trigger that
 * fills it is SECURITY DEFINER. `seq` is contiguous from 1; `prev_hash` binds
 * each entry to its predecessor. See `lib/audit-chain.ts` for the canonical
 * payload and `docs/WCDC-F07_DATABASE_LEAST_PRIVILEGE.md` for the limits.
 */
export const auditLogChain = pgTable(
  'audit_log_chain',
  {
    seq: bigint('seq', { mode: 'number' }).primaryKey(),
    auditId: varchar('audit_id', { length: 36 }).notNull().unique(),
    prevHash: varchar('prev_hash', { length: 64 }).notNull(),
    entryHash: varchar('entry_hash', { length: 64 }).notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    recordedIdx: index('audit_log_chain_recorded_idx').on(t.recordedAt),
  }),
);

/**
 * Single-row anchor. `legacy_row_count` is how many audit rows existed before
 * the chain started; the verifier re-counts unchained rows and reports a
 * mismatch, so deleting pre-chain history is visible too.
 */
export const auditChainState = pgTable('audit_chain_state', {
  id: integer('id').primaryKey(),
  genesisHash: varchar('genesis_hash', { length: 64 }).notNull(),
  legacyRowCount: bigint('legacy_row_count', { mode: 'number' }).notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
});
