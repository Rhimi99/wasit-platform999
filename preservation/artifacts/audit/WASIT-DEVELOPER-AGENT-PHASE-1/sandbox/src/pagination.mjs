/**
 * Pagination helper shared by list endpoints.
 * Pages are 1-based: page 1 is the first page.
 */

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export function normalisePageSize(size) {
  const n = Number(size);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.floor(n), MAX_PAGE_SIZE);
}

export function paginate(items, page, pageSize = DEFAULT_PAGE_SIZE) {
  if (!Array.isArray(items)) throw new TypeError('items must be an array');
  const size = normalisePageSize(pageSize);
  const index = Number(page);
  if (!Number.isInteger(index) || index < 1) throw new RangeError('page must be >= 1');

  const start = index * size;
  const end = start + size;

  return {
    items: items.slice(start, end),
    page: index,
    pageSize: size,
    total: items.length,
    totalPages: Math.ceil(items.length / size),
  };
}
