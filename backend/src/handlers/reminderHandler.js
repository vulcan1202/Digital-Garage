import { Hono } from 'hono';
import { withPool } from '../db/pool.js';
import { reminderRepository } from '../repositories/reminderRepository.js';
import { jsonSuccess, jsonError, noContent } from '../utils/response.js';
import { parseIntId, parseJsonBody, isValidDateStr, handleRepositoryError } from './handleError.js';

export const reminderHandler = {
  async list(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');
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
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');
    const body = await parseJsonBody(c);
    if (!body || !body.item_name) {
      return jsonError(c, 400, 'VALIDATION_ERROR', '請提供提醒項目名稱 (item_name)');
    }
    if (body.interval_km == null && body.interval_months == null) {
      return jsonError(c, 400, 'VALIDATION_ERROR', '里程週期與時間週期不可同時為空');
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
    if (!id) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的提醒 ID');
    const body = await parseJsonBody(c);
    if (!body) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的 JSON 請求格式');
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
    if (!id) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的提醒 ID');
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
    if (!id) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的提醒 ID');
    const body = (await parseJsonBody(c)) || {};
    const dateVal = body.completed_date || body.done_date;
    if (dateVal && !isValidDateStr(dateVal)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'completed_date 格式必須為 YYYY-MM-DD');
    }
    try {
      const data = await withPool(c.env, (pool) => reminderRepository.completeReminder(pool, userId, id, body));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  // 對齊前端 reminderService.ts & 舊 Go SyncBaseFromMaintenance: { maintenance_record_id, mileage, date }
  app.post('/sync-base', async (c) => {
    const userId = c.get('userId');
    const body = await parseJsonBody(c);
    if (!body || !body.maintenance_record_id || !Number.isInteger(Number(body.maintenance_record_id)) || Number(body.maintenance_record_id) <= 0) {
      return jsonError(c, 400, 'VALIDATION_ERROR', '請提供有效的 maintenance_record_id');
    }
    if (body.date != null && body.date !== '' && !isValidDateStr(body.date)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'date 格式必須為 YYYY-MM-DD');
    }
    if (body.mileage !== undefined && body.mileage !== null && (typeof body.mileage !== 'number' || body.mileage < 0)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'mileage 不可為負數');
    }
    try {
      const data = await withPool(c.env, (pool) =>
        reminderRepository.syncBaseFromMaintenance(
          pool,
          userId,
          Number(body.maintenance_record_id),
          body.mileage ?? null,
          body.date ?? null
        )
      );
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  return app;
}
