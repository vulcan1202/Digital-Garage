import { useQuery } from '@tanstack/react-query';
import { fuelPriceService } from '../../services/fuelPriceService';
import { FuelPriceResponse } from '../../types/database';
import { CachedFuelPriceSnapshot } from '../../utils/fuelPrice';
import { queryKeys } from './queryKeys';
import { cacheStorage, CACHE_KEYS } from '../../lib/cacheStorage';

export type FuelPriceQueryResult = FuelPriceResponse & {
  fromCache: boolean;
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 中油油價 Query Hook
 * - 成功：寫入本機快取快照，即以線上價為準（fromCache=false）
 * - 失敗／離線：fallback 到最近一次成功快照（fromCache=true），
 *   未來日期與過期判定交由 utils/fuelPrice.ts 純函式統一防呆
 */
export function useFuelPrices(date: string) {
  return useQuery<FuelPriceQueryResult>({
    queryKey: queryKeys.fuelPrices(date),
    queryFn: async () => {
      try {
        const data = await fuelPriceService.getFuelPrices(date);
        const snapshot: CachedFuelPriceSnapshot = {
          cachedAt: new Date().toISOString(),
          date,
          prices: Array.isArray(data.prices) ? data.prices : [],
        };
        await cacheStorage.setItem(CACHE_KEYS.FUEL_PRICES, snapshot);
        return { ...data, fromCache: false };
      } catch (err) {
        const cached = await cacheStorage.getItem<CachedFuelPriceSnapshot>(CACHE_KEYS.FUEL_PRICES);
        if (cached && Array.isArray(cached.prices)) {
          return {
            date,
            source: 'cpc',
            stale: true,
            fetched_at: cached.cachedAt,
            prices: cached.prices,
            fromCache: true,
          };
        }
        throw err;
      }
    },
    enabled: typeof date === 'string' && DATE_PATTERN.test(date),
    staleTime: 60 * 60 * 1000,
    retry: 1,
  });
}
