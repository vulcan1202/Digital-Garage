/**
 * 標準成功 JSON 回應
 * @param {import('hono').Context} c
 * @param {number} status
 * @param {any} data
 */
export function jsonSuccess(c, status, data) {
  return c.json({ data }, status);
}

/**
 * 標準錯誤 JSON 回應，嚴格對齊前端 AppError
 * @param {import('hono').Context} c
 * @param {number} status
 * @param {string} code
 * @param {string} message
 */
export function jsonError(c, status, code, message) {
  return c.json({ error: code, message }, status);
}

/**
 * 記錄內部真實錯誤並輸出脫敏後的 500 DATABASE_ERROR
 * @param {import('hono').Context} c
 * @param {unknown} err
 */
export function databaseError(c, err) {
  console.error('[DATABASE_ERROR]', err);
  return jsonError(c, 500, 'DATABASE_ERROR', '資料庫操作異常，請稍後再試');
}

/**
 * 204 No Content 回應
 * @param {import('hono').Context} c
 */
export function noContent(c) {
  return c.body(null, 204);
}
