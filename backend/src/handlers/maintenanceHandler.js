import { Hono } from 'hono';
import { withPool } from '../db/pool.js';
import { maintenanceRepository } from '../repositories/maintenanceRepository.js';
import { jsonSuccess, jsonError, noContent } from '../utils/response.js';
import { parseIntId, parseJsonBody, handleRepositoryError } from './handleError.js';

export const maintenanceHandler = {
  async list(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'BAD_REQUEST', '無效的車輛 ID');
    try {
      const data = await withPool(c.env, (pool) => maintenanceRepository.listMaintenance(pool, userId, vehicleId));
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
    if (!body || !body.service_date || !body.item_name || body.mileage == null) {
      return jsonError(c, 400, 'BAD_REQUEST', '請提供保養日期、項目名稱與里程');
    }
    try {
      const data = await withPool(c.env, (pool) => maintenanceRepository.createMaintenance(pool, userId, vehicleId, body));
      return jsonSuccess(c, 201, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  },
};

export function createMaintenanceRoutes() {
  const app = new Hono();

  app.patch('/:id', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'BAD_REQUEST', '無效的工單 ID');
    const body = await parseJsonBody(c);
    if (!body) return jsonError(c, 400, 'BAD_REQUEST', '無效的 JSON 請求格式');
    try {
      const data = await withPool(c.env, (pool) => maintenanceRepository.updateMaintenance(pool, userId, id, body));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.delete('/:id', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'BAD_REQUEST', '無效的工單 ID');
    try {
      await withPool(c.env, (pool) => maintenanceRepository.deleteMaintenance(pool, userId, id));
      return noContent(c);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.post('/:id/photos', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'BAD_REQUEST', '無效的工單 ID');
    const body = await parseJsonBody(c);
    if (!body || !Array.isArray(body.urls) || body.urls.length === 0) {
      return jsonError(c, 400, 'BAD_REQUEST', '請提供相片 urls 陣列');
    }
    try {
      const data = await withPool(c.env, (pool) => maintenanceRepository.addPhotos(pool, userId, id, body.urls));
      return jsonSuccess(c, 201, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.delete('/photos/:photoId', async (c) => {
    const userId = c.get('userId');
    const photoId = parseIntId(c.req.param('photoId'));
    if (!photoId) return jsonError(c, 400, 'BAD_REQUEST', '無效的相片 ID');
    try {
      await withPool(c.env, (pool) => maintenanceRepository.deletePhoto(pool, userId, photoId));
      return noContent(c);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  return app;
}
