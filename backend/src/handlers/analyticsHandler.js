import { withPool } from '../db/pool.js';
import { analyticsRepository } from '../repositories/analyticsRepository.js';
import { jsonSuccess, jsonError } from '../utils/response.js';
import { parseIntId, handleRepositoryError } from './handleError.js';

export const analyticsHandler = {
  async getCostAnalytics(c) {
    const userId = c.get('userId');
    const vehicleId = parseIntId(c.req.param('vehicleId'));
    if (!vehicleId) return jsonError(c, 400, 'VALIDATION_ERROR', '無效的車輛 ID');

    const rawMonths = c.req.query('months');
    let months = 12;
    if (rawMonths !== undefined && rawMonths !== '') {
      const parsed = parseIntId(rawMonths);
      if (!parsed) {
        return jsonError(c, 400, 'VALIDATION_ERROR', 'months 參數必須為正整數');
      }
      months = Math.min(24, Math.max(1, parsed));
    }

    try {
      const data = await withPool(c.env, (pool) => analyticsRepository.getCostAnalytics(pool, userId, vehicleId, months));
      return jsonSuccess(c, 200, data);
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  },
};
