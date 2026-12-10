/**
 * Order status handling for the seller sub-order.
 */

export const ORDER_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'COMPLETED',
  'CANCELLED',
];

const KNOWN = new Set(ORDER_STATUSES);

export function setOrderStatus(current, next) {
  if (!KNOWN.has(current)) throw new Error(`unknown current status: ${current}`);
  if (!KNOWN.has(next)) throw new Error(`invalid status: ${next}`);
  return next;
}

export function isTerminal(status) {
  return status === 'COMPLETED' || status === 'CANCELLED';
}
