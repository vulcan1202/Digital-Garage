import { NotFoundError, ConflictError } from '../repositories/errors.js';
import { jsonError, databaseError } from '../utils/response.js';

/**
 * 嚴格解析正整數 ID (對齊 Go strconv.Atoi，拒絕 1.0、0x10、1e2)
 * @param {string | undefined} raw
 * @returns {number | null}
 */
export function parseIntId(raw) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    return null;
  }
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

/**
 * 驗證 YYYY-MM-DD 日期格式
 * @param {unknown} val
 * @returns {boolean}
 */
export function isValidDateStr(val) {
  if (typeof val !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    return false;
  }
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * 取得台灣時區 (UTC+8) 當前日期字串 YYYY-MM-DD
 * @returns {string}
 */
export function getTaiwanToday() {
  const now = new Date(Date.now() + 8 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

/**
 * 取得台灣時區 (UTC+8) 當前年月資訊
 * @returns {{ year: number, month: number, day: number, todayStr: string }}
 */
export function getTaiwanNowParts() {
  const tw = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const year = tw.getUTCFullYear();
  const month = tw.getUTCMonth() + 1; // 1-12
  const day = tw.getUTCDate();
  const todayStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, todayStr };
}

export async function parseJsonBody(c) {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
}

// PostgreSQL 資料驗證類錯誤碼 -> HTTP 400 VALIDATION_ERROR
const PG_VALIDATION_ERROR_CODES = new Set([
  '22P02', // invalid_text_representation (enum / int / date)
  '22007', // invalid_datetime_format
  '22008', // datetime_field_overflow
  '23502', // not_null_violation
  '23503', // foreign_key_violation
  '23514', // check_violation
]);

export function handleRepositoryError(c, err) {
  if (err instanceof NotFoundError) {
    return jsonError(c, 404, 'NOT_FOUND', err.message);
  }
  if (err instanceof ConflictError) {
    return jsonError(c, 409, 'CONFLICT', err.message);
  }
  if (err && typeof err === 'object' && 'code' in err) {
    if (PG_VALIDATION_ERROR_CODES.has(err.code)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', '輸入資料不符合欄位格式或規則限制');
    }
    if (err.code === '23505') {
      return jsonError(c, 409, 'CONFLICT', '資料已存在或違反唯一性限制');
    }
  }
  return databaseError(c, err);
}
