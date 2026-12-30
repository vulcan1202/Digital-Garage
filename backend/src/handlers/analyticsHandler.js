import { withPool } from '../db/pool.js';
import { analyticsRepository } from '../repositories/analyticsRepository.js';
import { jsonSuccess, jsonError } from '../utils/response.js';
import { parseIntId, handleRepositoryError } from './handleError.js';

export const analyticsHandler = {
  async getCostAnalytics(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'BAD_REQUEST', '無效的車輛 ID');

    const startDate = c.req.query('start_date') || null;
    const endDate = c.req.query('end_date') || null;

    try {
      const data = await withPool(c.env, (pool) => analyticsRepository.getCostAnalytics(pool, userId, vehicleId, startDate, endDate));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  },
};
