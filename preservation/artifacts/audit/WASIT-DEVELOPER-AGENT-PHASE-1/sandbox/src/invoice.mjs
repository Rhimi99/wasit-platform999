/**
 * Invoice arithmetic. Amounts are Tunisian dinars; the smallest unit is the
 * millime, so any stored amount must carry at most three decimals.
 */

export const TND_SCALE = 3;

export function lineTotal(line) {
  const qty = Number(line.qty);
  const price = Number(line.unitPrice);
  const tax = Number(line.taxRate ?? 0);
  if (!Number.isFinite(qty) || !Number.isFinite(price) || !Number.isFinite(tax)) {
    throw new TypeError('invalid invoice line');
  }
  if (qty <= 0) throw new RangeError('qty must be positive');
  return price * qty * (1 + tax);
}

export function invoiceTotal(lines) {
  if (!Array.isArray(lines)) throw new TypeError('lines must be an array');
  let total = 0;
  for (const line of lines) total += lineTotal(line);
  return total;
}
