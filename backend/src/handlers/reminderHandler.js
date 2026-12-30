import { Hono } from 'hono';
import { withPool } from '../db/pool.js';
import { reminderRepository } from '../repositories/reminderRepository.js';
import { jsonSuccess, jsonError, noContent } from '../utils/response.js';
import { parseIntId, parseJsonBody, handleRepositoryError } from './handleError.js';

export const reminderHandler = {
  async list(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'BAD_REQUEST', '無效的車輛 ID');
    try {
      const data = await withPool(c.env, (pool) => reminderRepository.listReminders(pool, userId, vehicleId));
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
    if (!body || !body.item_name) {
      return jsonError(c, 400, 'BAD_REQUEST', '請提供提醒項目名稱 (item_name)');
    }
    try {
      const data = await withPool(c.env, (pool) => reminderRepository.createReminder(pool, userId, vehicleId, body));
      return jsonSuccess(c, 201, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  },
};

export function createReminderRoutes() {
  const app = new Hono();

  app.patch('/:id', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'BAD_REQUEST', '無效的提醒 ID');
    const body = await parseJsonBody(c);
    if (!body) return jsonError(c, 400, 'BAD_REQUEST', '無效的 JSON 請求格式');
    try {
      const data = await withPool(c.env, (pool) => reminderRepository.updateReminder(pool, userId, id, body));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.delete('/:id', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'BAD_REQUEST', '無效的提醒 ID');
    try {
      await withPool(c.env, (pool) => reminderRepository.deleteReminder(pool, userId, id));
      return noContent(c);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.post('/:id/complete', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'BAD_REQUEST', '無效的提醒 ID');
    const body = (await parseJsonBody(c)) || {};
    try {
      const data = await withPool(c.env, (pool) => reminderRepository.completeReminder(pool, userId, id, body));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.post('/sync-base', async (c) => {
    const userId = c.get('userId');
    const body = await parseJsonBody(c);
    if (!body || !body.vehicle_id || !Array.isArray(body.reminder_ids)) {
      return jsonError(c, 400, 'BAD_REQUEST', '請提供 vehicle_id 與 reminder_ids');
    }
    try {
      const data = await withPool(c.env, (pool) => reminderRepository.syncBase(pool, userId, body));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  return app;
}
