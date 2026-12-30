import { Hono } from 'hono';
import { withPool } from '../db/pool.js';
import { recurringExpenseRepository } from '../repositories/recurringExpenseRepository.js';
import { jsonSuccess, jsonError, noContent } from '../utils/response.js';
import { parseIntId, parseJsonBody, handleRepositoryError } from './handleError.js';

export const recurringExpenseHandler = {
  async list(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'BAD_REQUEST', '無效的車輛 ID');
    try {
      const data = await withPool(c.env, (pool) => recurringExpenseRepository.list(pool, userId, vehicleId));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  },

  async create(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'BAD_REQUEST', '無效的車輛 ID');
    const body = await parseJsonBody(c);
    if (!body || !body.category || !body.title || body.amount == null || !body.paid_date || !body.coverage_start_date || !body.coverage_end_date) {
      return jsonError(c, 400, 'BAD_REQUEST', '請提供完整的規費資訊 (category, title, amount, paid_date, coverage_start_date, coverage_end_date)');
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
    if (!vehicleId) return jsonError(c, 400, 'BAD_REQUEST', '無效的車輛 ID');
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
    if (!id) return jsonError(c, 400, 'BAD_REQUEST', '無效的規費 ID');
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
    if (!id) return jsonError(c, 400, 'BAD_REQUEST', '無效的規費 ID');
    const body = await parseJsonBody(c);
    if (!body) return jsonError(c, 400, 'BAD_REQUEST', '無效的 JSON 請求格式');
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
    if (!id) return jsonError(c, 400, 'BAD_REQUEST', '無效的規費 ID');
    try {
      await withPool(c.env, (pool) => recurringExpenseRepository.delete(pool, userId, id));
      return noContent(c);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  return app;
}
