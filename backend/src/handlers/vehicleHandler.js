import { Hono } from 'hono';
import { withPool } from '../db/pool.js';
import { vehicleRepository } from '../repositories/vehicleRepository.js';
import { jsonSuccess, jsonError, noContent } from '../utils/response.js';
import { parseIntId, parseJsonBody, handleRepositoryError } from './handleError.js';

export function createVehicleRoutes() {
  const app = new Hono();

  app.get('/', async (c) => {
    const userId = c.get('userId');
    try {
      const data = await withPool(c.env, (pool) => vehicleRepository.listVehicles(pool, userId));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.post('/', async (c) => {
    const userId = c.get('userId');
    const body = await parseJsonBody(c);
    if (!body || !body.brand || !body.model) {
      return jsonError(c, 400, 'VALIDATION_ERROR', '請提供有效的車輛品牌 (brand) 與型號 (model)');
    }
    try {
      const data = await withPool(c.env, (pool) => vehicleRepository.createVehicle(pool, userId, body));
      return jsonSuccess(c, 201, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.get('/:vehicleId', async (c) => {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');
    try {
      const data = await withPool(c.env, (pool) => vehicleRepository.getVehicleByID(pool, userId, vehicleId));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.patch('/:vehicleId', async (c) => {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');
    const body = await parseJsonBody(c);
    if (!body) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的 JSON 請求格式');
    try {
      const data = await withPool(c.env, (pool) => vehicleRepository.updateVehicle(pool, userId, vehicleId, body));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.delete('/:vehicleId', async (c) => {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');
    try {
      await withPool(c.env, (pool) => vehicleRepository.deleteVehicle(pool, userId, vehicleId));
      return noContent(c);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.get('/:vehicleId/photos', async (c) => {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');
    try {
      const data = await withPool(c.env, (pool) => vehicleRepository.listPhotos(pool, userId, vehicleId));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.post('/:vehicleId/photos', async (c) => {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');
    const body = await parseJsonBody(c);
    if (!body || !body.url) return jsonError(c, 400, 'VALIDATION_ERROR', '請提供相片 URL');
    const sortOrder = typeof body.sort_order === 'number' && Number.isInteger(body.sort_order) ? body.sort_order : null;
    try {
      const data = await withPool(c.env, (pool) => vehicleRepository.addPhoto(pool, userId, vehicleId, body.url, body.is_cover === true, sortOrder));
      return jsonSuccess(c, 201, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  // 前端 vehicleService.ts 使用 PATCH 設定封面照片
  app.patch('/:vehicleId/photos/:photoId/cover', async (c) => {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    const photoId = parseIntId(c.req.param('photoId'));
    if (!vehicleId || !photoId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的 ID');
    try {
      const data = await withPool(c.env, (pool) => vehicleRepository.setCoverPhoto(pool, userId, vehicleId, photoId));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.delete('/:vehicleId/photos/:photoId', async (c) => {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    const photoId = parseIntId(c.req.param('photoId'));
    if (!vehicleId || !photoId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的 ID');
    try {
      await withPool(c.env, (pool) => vehicleRepository.deletePhoto(pool, userId, vehicleId, photoId));
      return noContent(c);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.post('/:vehicleId/sync-mileage', async (c) => {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');
    try {
      const data = await withPool(c.env, (pool) => vehicleRepository.syncMileage(pool, userId, vehicleId));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  return app;
}
