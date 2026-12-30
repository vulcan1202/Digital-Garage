import { Hono } from 'hono';
import { withPool } from '../db/pool.js';
import { refuelRepository } from '../repositories/refuelRepository.js';
import { jsonSuccess, jsonError, noContent } from '../utils/response.js';
import { parseIntId, parseJsonBody, handleRepositoryError } from './handleError.js';

export const refuelHandler = {
  async list(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'BAD_REQUEST', '無效的車輛 ID');
    try {
      const data = await withPool(c.env, (pool) => refuelRepository.listRefuels(pool, userId, vehicleId));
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
    if (!body || !body.refuel_date || body.mileage == null) {
      return jsonError(c, 400, 'BAD_REQUEST', '請提供加油日期與里程');
    }
    try {
      const data = await withPool(c.env, (pool) => refuelRepository.createRefuel(pool, userId, vehicleId, body));
      return jsonSuccess(c, 201, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  },
};

export function createRefuelRoutes() {
  const app = new Hono();

  app.patch('/:id', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'BAD_REQUEST', '無效的紀錄 ID');
    const body = await parseJsonBody(c);
    if (!body) return jsonError(c, 400, 'BAD_REQUEST', '無效的 JSON 請求格式');
    try {
      const data = await withPool(c.env, (pool) => refuelRepository.updateRefuel(pool, userId, id, body));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.delete('/:id', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'BAD_REQUEST', '無效的紀錄 ID');
    try {
      await withPool(c.env, (pool) => refuelRepository.deleteRefuel(pool, userId, id));
      return noContent(c);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  return app;
}
