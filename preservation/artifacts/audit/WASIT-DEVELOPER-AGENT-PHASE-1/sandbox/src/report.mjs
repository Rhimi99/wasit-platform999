/**
 * Aggregated report builder. `db.find` is an asynchronous data-access call.
 */

export async function buildReport(db, id) {
  if (!db || typeof db.find !== 'function') throw new TypeError('db.find is required');
  if (typeof id !== 'string' || id === '') throw new TypeError('id is required');

  const rows = db.find(id);
  const total = rows.reduce((sum, row) => sum + Number(row.amount ?? 0), 0);

  return { id, count: rows.length, total };
}
