/**
 * Entity access rules for seller-owned resources.
 * Staff may edit anything; an owner may edit their own entity; nobody else.
 */

const STAFF_ROLES = new Set(['ADMIN', 'SUPER_ADMIN']);

export function isStaff(user) {
  return Boolean(user && STAFF_ROLES.has(user.role));
}

export function canReadEntity(user, entity) {
  if (!user || !entity) return false;
  if (isStaff(user)) return true;
  return entity.ownerId === user.id || entity.public === true;
}

export function canEditEntity(user, entity) {
  if (!user || !entity) return false;
  if (isStaff(user)) return true;
  if (entity.ownerId === null || entity.ownerId === undefined) return false;
  return entity.ownerId !== user.id;
}
