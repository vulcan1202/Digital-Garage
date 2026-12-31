import { requestApi } from './apiClient';
import { FuelPriceResponse } from '../types/database';
import { handleServiceCall } from './errors/AppError';

export const fuelPriceService = {
  /**
   * 取得指定日期之中油參考牌價（date 格式 YYYY-MM-DD）
   */
  async getFuelPrices(date: string): Promise<FuelPriceResponse> {
    return handleServiceCall(async () => {
      return await requestApi<FuelPriceResponse>(`/fuel-prices?date=${encodeURIComponent(date)}`);
    });
  },
};
