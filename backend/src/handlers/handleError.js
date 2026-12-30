import { NotFoundError, ConflictError } from '../repositories/errors.js';
import { jsonError, databaseError } from '../utils/response.js';

export function parseIntId(raw, label = 'ID') {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

export async function parseJsonBody(c) {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
}

export function handleRepositoryError(c, err) {
  if (err instanceof NotFoundError) {
    return jsonError(c, 404, 'NOT_FOUND', err.message);
  }
  if (err instanceof ConflictError) {
    return jsonError(c, 409, 'CONFLICT', err.message);
  }
  return databaseError(c, err);
}
