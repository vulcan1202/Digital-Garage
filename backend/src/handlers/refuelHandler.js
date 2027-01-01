import { Hono } from 'hono';
import { withPool } from '../db/pool.js';
import { refuelRepository } from '../repositories/refuelRepository.js';
import { jsonSuccess, jsonError, noContent } from '../utils/response.js';
import { parseIntId, parseJsonBody, isValidDateStr, handleRepositoryError } from './handleError.js';

export const refuelHandler = {
  async list(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');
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
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');
    const body = await parseJsonBody(c);
    if (!body || !body.refuel_date || body.mileage == null || body.volume == null || body.total_cost == null || !body.fuel_type) {
      return jsonError(c, 400, 'VALIDATION_ERROR', '請提供完整的加油資訊 (refuel_date, mileage, volume, total_cost, fuel_type)');
    }
    if (!isValidDateStr(body.refuel_date)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'refuel_date 格式必須為 YYYY-MM-DD');
    }
    if (typeof body.mileage !== 'number' || body.mileage < 0) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'mileage 不可為負數');
    }
    if (typeof body.volume !== 'number' || body.volume <= 0) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'volume 必須大於 0');
    }
    if (typeof body.total_cost !== 'number' || body.total_cost < 0) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'total_cost 不可為負數');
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
    if (!id) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的紀錄 ID');
    const body = await parseJsonBody(c);
    if (!body) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的 JSON 請求格式');
    if (body.refuel_date !== undefined && !isValidDateStr(body.refuel_date)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'refuel_date 格式必須為 YYYY-MM-DD');
    }
    // 數值欄位驗證（PATCH 僅提供需驗證的欄位；自動補算屬前端職責，後端只驗證）
    if (body.mileage !== undefined && (typeof body.mileage !== 'number' || body.mileage < 0)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'mileage 不可為負數');
    }
    if (body.volume !== undefined && (typeof body.volume !== 'number' || body.volume <= 0)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'volume 必須大於 0');
    }
    if (body.total_cost !== undefined && (typeof body.total_cost !== 'number' || body.total_cost < 0)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'total_cost 不可為負數');
    }
    if (body.price_per_unit !== undefined && body.price_per_unit !== null && typeof body.price_per_unit !== 'number') {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'price_per_unit 必須為數字或 null');
    }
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
    if (!id) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的紀錄 ID');
    try {
      await withPool(c.env, (pool) => refuelRepository.deleteRefuel(pool, userId, id));
      return noContent(c);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  return app;
}
