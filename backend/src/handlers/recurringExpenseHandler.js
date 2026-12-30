import { Hono } from 'hono';
import { withPool } from '../db/pool.js';
import { recurringExpenseRepository, VALID_RECURRING_CATEGORY_SET } from '../repositories/recurringExpenseRepository.js';
import { jsonSuccess, jsonError, noContent } from '../utils/response.js';
import { parseIntId, parseJsonBody, isValidDateStr, handleRepositoryError } from './handleError.js';

export const recurringExpenseHandler = {
  async list(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');

    const category = (c.req.query('category') || '').trim();
    if (category && !VALID_RECURRING_CATEGORY_SET.has(category)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', '無效的規費分類 (category)');
    }

    try {
      const data = await withPool(c.env, (pool) => recurringExpenseRepository.list(pool, userId, vehicleId, category));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  },

  async create(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');
    const body = await parseJsonBody(c);
    if (!body || !body.category || !body.title || body.amount == null || !body.paid_date || !body.coverage_start_date || !body.coverage_end_date) {
      return jsonError(c, 400, 'VALIDATION_ERROR', '請提供完整的規費資訊 (category, title, amount, paid_date, coverage_start_date, coverage_end_date)');
    }
    if (!VALID_RECURRING_CATEGORY_SET.has(body.category)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', '無效的規費分類 (category)');
    }
    if (typeof body.title !== 'string' || body.title.trim().length === 0 || body.title.length > 100) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'title 長度必須介於 1 至 100 字元');
    }
    if (typeof body.amount !== 'number' || body.amount < 0) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'amount 不可為負數');
    }
    if (!isValidDateStr(body.paid_date) || !isValidDateStr(body.coverage_start_date) || !isValidDateStr(body.coverage_end_date)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', '日期格式必須為 YYYY-MM-DD');
    }
    if (body.coverage_end_date < body.coverage_start_date) {
      return jsonError(c, 400, 'VALIDATION_ERROR', '涵蓋結束日不可早於開始日');
    }
    try {
      const data = await withPool(c.env, (pool) => recurringExpenseRepository.create(pool, userId, vehicleId, body));
      return jsonSuccess(c, 201, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  },

  async getLatestStatus(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');
    try {
      const data = await withPool(c.env, (pool) => recurringExpenseRepository.getLatestStatus(pool, userId, vehicleId));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  },
};

export function createRecurringExpenseRoutes() {
  const app = new Hono();

  app.get('/:id', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的規費 ID');
    try {
      const data = await withPool(c.env, (pool) => recurringExpenseRepository.getByID(pool, userId, id));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.patch('/:id', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的規費 ID');
    const body = await parseJsonBody(c);
    if (!body) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的 JSON 請求格式');
    if (body.category !== undefined && !VALID_RECURRING_CATEGORY_SET.has(body.category)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', '無效的規費分類 (category)');
    }
    if (body.amount !== undefined && (typeof body.amount !== 'number' || body.amount < 0)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'amount 不可為負數');
    }
    if (body.title !== undefined && (typeof body.title !== 'string' || body.title.trim().length === 0 || body.title.length > 100)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'title 長度必須介於 1 至 100 字元');
    }
    for (const key of ['paid_date', 'coverage_start_date', 'coverage_end_date']) {
      if (body[key] !== undefined && !isValidDateStr(body[key])) {
        return jsonError(c, 400, 'VALIDATION_ERROR', `${key} 格式必須為 YYYY-MM-DD`);
      }
    }
    if (body.coverage_start_date && body.coverage_end_date && body.coverage_end_date < body.coverage_start_date) {
      return jsonError(c, 400, 'VALIDATION_ERROR', '涵蓋結束日不可早於開始日');
    }
    try {
      const data = await withPool(c.env, (pool) => recurringExpenseRepository.update(pool, userId, id, body));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.delete('/:id', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的規費 ID');
    try {
      await withPool(c.env, (pool) => recurringExpenseRepository.delete(pool, userId, id));
      return noContent(c);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  return app;
}
