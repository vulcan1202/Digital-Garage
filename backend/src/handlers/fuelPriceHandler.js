import { withPool } from '../db/pool.js';
import { CPC_SOURCE } from '../integrations/cpcPriceClient.js';
import { fuelPriceService } from '../services/fuelPriceService.js';
import { jsonSuccess, jsonError } from '../utils/response.js';
import { isValidDateStr, getTaiwanToday, handleRepositoryError } from './handleError.js';

export const fuelPriceHandler = {
  /**
   * GET /api/v1/fuel-prices?date=YYYY-MM-DD
   * date 省略時預設為台灣今日；不可晚於台灣今日
   */
  async getPrices(c) {
    const today = getTaiwanToday();
    const rawDate = c.req.query('date');
    const date = rawDate === undefined || rawDate === '' ? today : rawDate;

    if (!isValidDateStr(date)) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'date 格式必須為 YYYY-MM-DD');
    }
    if (date > today) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'date 不可晚於今日');
    }

    try {
      const result = await withPool(c.env, (pool) => fuelPriceService.getDailyPrices(pool, date));
      return jsonSuccess(c, 200, {
        date,
        source: CPC_SOURCE,
        stale: result.stale,
        fetched_at: result.fetched_at,
        prices: result.prices,
      });
    } catch (err) {
      return handleRepositoryError(c, err);
    }
  },
};
