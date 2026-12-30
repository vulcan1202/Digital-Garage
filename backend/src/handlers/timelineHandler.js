import { withPool } from '../db/pool.js';
import { timelineRepository } from '../repositories/timelineRepository.js';
import { jsonSuccess, jsonError } from '../utils/response.js';
import { parseIntId, handleRepositoryError } from './handleError.js';

export const timelineHandler = {
  async getTimeline(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');

    const rawLimit = Number(c.req.query('limit'));
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(100, rawLimit) : 20;

    const rawOffset = Number(c.req.query('offset'));
    const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

    try {
      const data = await withPool(c.env, (pool) => timelineRepository.getTimeline(pool, userId, vehicleId, limit, offset));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  },
};
