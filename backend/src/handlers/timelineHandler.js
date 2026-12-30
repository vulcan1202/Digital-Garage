import { withPool } from '../db/pool.js';
import { timelineRepository } from '../repositories/timelineRepository.js';
import { jsonSuccess, jsonError } from '../utils/response.js';
import { parseIntId, handleRepositoryError } from './handleError.js';

export const timelineHandler = {
  async getTimeline(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'BAD_REQUEST', '無效的車輛 ID');

    const limit = Math.min(100, Math.max(1, Number(c.req.query('limit')) || 50));
    const offset = Math.max(0, Number(c.req.query('offset')) || 0);

    try {
      const data = await withPool(c.env, (pool) => timelineRepository.getTimeline(pool, userId, vehicleId, limit, offset));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  },
};
