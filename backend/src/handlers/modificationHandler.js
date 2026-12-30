import { Hono } from 'hono';
import { withPool } from '../db/pool.js';
import { modificationRepository } from '../repositories/modificationRepository.js';
import { jsonSuccess, jsonError, noContent } from '../utils/response.js';
import { parseIntId, parseJsonBody, handleRepositoryError } from './handleError.js';

export const modificationHandler = {
  async list(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');
    try {
      const data = await withPool(c.env, (pool) => modificationRepository.listModifications(pool, userId, vehicleId));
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
    if (!body || !body.item_name || !body.category) {
      return jsonError(c, 400, 'VALIDATION_ERROR', '請提供改裝品名稱 (item_name) 與分類 (category)');
    }
    try {
      const data = await withPool(c.env, (pool) => modificationRepository.createModification(pool, userId, vehicleId, body));
      return jsonSuccess(c, 201, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  },
};

export function createModificationRoutes() {
  const app = new Hono();

  app.get('/:id', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的改裝品 ID');
    try {
      const data = await withPool(c.env, (pool) => modificationRepository.getDetails(pool, userId, id));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.patch('/:id', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的改裝品 ID');
    const body = await parseJsonBody(c);
    if (!body) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的 JSON 請求格式');
    try {
      const data = await withPool(c.env, (pool) => modificationRepository.updateModification(pool, userId, id, body));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.delete('/:id', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的改裝品 ID');
    try {
      await withPool(c.env, (pool) => modificationRepository.deleteModification(pool, userId, id));
      return noContent(c);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  // 對齊前端 modificationService.ts: 送 { photos: [{ url, photo_type }] }
  app.post('/:id/photos', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的改裝品 ID');
    const body = await parseJsonBody(c);
    if (!body) return jsonError(c, 400, 'VALIDATION_ERROR', '請求資料格式錯誤');
    const items = Array.isArray(body.photos) ? body.photos : [];
    if (items.length === 0) {
      return jsonSuccess(c, 201, []);
    }
    try {
      const data = await withPool(c.env, (pool) => modificationRepository.addPhotos(pool, userId, id, items));
      return jsonSuccess(c, 201, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  // 對齊前端 modificationService.ts & 舊 Go: 回傳 { photo_url } 供清理 Supabase Storage
  app.delete('/photos/:photoId', async (c) => {
    const userId = c.get('userId');
    const photoId = parseIntId(c.req.param('photoId'));
    if (!photoId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的相片 ID');
    try {
      const photoUrl = await withPool(c.env, (pool) => modificationRepository.deletePhoto(pool, userId, photoId));
      return jsonSuccess(c, 200, { photo_url: photoUrl });
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.post('/:id/setting-sets', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    if (!id) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的改裝品 ID');
    const body = await parseJsonBody(c);
    if (!body || !body.name) return jsonError(c, 400, 'VALIDATION_ERROR', '請提供設定組名稱');
    try {
      const data = await withPool(c.env, (pool) => modificationRepository.createSettingSet(pool, userId, id, body));
      return jsonSuccess(c, 201, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.put('/:id/setting-sets/:setId/current', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    const setId = parseIntId(c.req.param('setId'));
    if (!id || !setId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的 ID');
    try {
      const data = await withPool(c.env, (pool) => modificationRepository.setCurrentSettingSet(pool, userId, id, setId));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.patch('/:id/setting-sets/:setId', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    const setId = parseIntId(c.req.param('setId'));
    if (!id || !setId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的 ID');
    const body = await parseJsonBody(c);
    if (!body) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的 JSON 請求格式');
    try {
      const data = await withPool(c.env, (pool) => modificationRepository.updateSettingSet(pool, userId, id, setId, body));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.delete('/:id/setting-sets/:setId', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    const setId = parseIntId(c.req.param('setId'));
    if (!id || !setId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的 ID');
    try {
      await withPool(c.env, (pool) => modificationRepository.deleteSettingSet(pool, userId, id, setId));
      return noContent(c);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  app.post('/:id/setting-sets/:setId/clone', async (c) => {
    const userId = c.get('userId');
    const id = parseIntId(c.req.param('id'));
    const setId = parseIntId(c.req.param('setId'));
    if (!id || !setId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的 ID');
    const body = (await parseJsonBody(c)) || {};
    try {
      const data = await withPool(c.env, (pool) => modificationRepository.cloneSettingSet(pool, userId, id, setId, body.name));
      return jsonSuccess(c, 201, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  });

  return app;
}
