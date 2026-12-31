import {
  CPC_SOURCE,
  fetchCpcRetailPrices,
} from '../integrations/cpcPriceClient.js';
import { fuelPriceRepository } from '../repositories/fuelPriceRepository.js';

/** 距最近一次成功抓取未滿此時間不重複打上游（毫秒） */
export const REFRESH_THROTTLE_MS = 60 * 60 * 1000;
/** 最新有效生效日距今達此天數即視為需要刷新 */
export const REFRESH_STALE_DAYS = 7;

// 模組層（單一 Worker isolate）抓取嘗試節流：上游失敗時避免每個請求都等逾時
let lastAttemptAt = 0;

/** 測試輔助：重設模組層節流狀態 */
export function resetRefreshThrottle() {
  lastAttemptAt = 0;
}

function formatTaiwanDate(date = new Date()) {
  const tw = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return tw.toISOString().slice(0, 10);
}

function toUtcMs(dateStr) {
  return Date.parse(`${dateStr}T00:00:00Z`);
}

/**
 * 計算兩個 YYYY-MM-DD 日期相差天數（to - from）
 */
export function diffDays(fromDate, toDate) {
  return Math.round((toUtcMs(toDate) - toUtcMs(fromDate)) / 86400000);
}

/**
 * 是否需要向中油刷新牌價（最新有效生效日不存在或已滿 7 天）
 * 使用 >= 7 而非 > 7：週一當天與上週一剛好差 7 天，必須觸發刷新。
 * @param {{ latestEffectiveDate: string | null }} coverage
 * @param {string} today YYYY-MM-DD（台灣今日）
 */
export function needsRefresh(coverage, today) {
  if (!coverage || !coverage.latestEffectiveDate) return true;
  return diffDays(coverage.latestEffectiveDate, today) >= REFRESH_STALE_DAYS;
}

/**
 * 強制刷新牌價（cron 預熱／重試用）：不論新鮮度一律嘗試抓取並 upsert
 * @param {import('pg').Pool} pool
 * @param {{ fetchImpl?: typeof fetch, now?: Date }} [options]
 * @returns {Promise<{ refreshed: boolean, upserted: number }>}
 */
export async function refreshPrices(pool, options = {}) {
  const now = options.now ?? new Date();
  lastAttemptAt = now.getTime();
  const rows = await fetchCpcRetailPrices({ fetchImpl: options.fetchImpl });
  if (rows.length === 0) {
    return { refreshed: false, upserted: 0 };
  }
  const upserted = await fuelPriceRepository.upsertFuelPrices(pool, rows);
  return { refreshed: true, upserted };
}

/**
 * 取得指定日期各油品有效牌價；資料過舊時先嘗試刷新，失敗則降級回既有快照
 * @param {import('pg').Pool} pool
 * @param {string} date YYYY-MM-DD（已驗證）
 * @param {{ fetchImpl?: typeof fetch, now?: Date }} [options]
 * @returns {Promise<{ prices: Array, stale: boolean, fetched_at: string | null }>}
 */
export async function getDailyPrices(pool, date, options = {}) {
  const now = options.now ?? new Date();
  const today = formatTaiwanDate(now);

  const coverage = await fuelPriceRepository.getPriceCoverage(pool, today, CPC_SOURCE);
  let fetchedAt = coverage.lastFetchedAt ? new Date(coverage.lastFetchedAt) : null;
  let stale = false;

  if (needsRefresh(coverage, today)) {
    const lastFetchedMs = fetchedAt ? fetchedAt.getTime() : 0;
    const throttledBySuccess = lastFetchedMs > 0 && now.getTime() - lastFetchedMs < REFRESH_THROTTLE_MS;
    const throttledByAttempt = lastAttemptAt > 0 && now.getTime() - lastAttemptAt < REFRESH_THROTTLE_MS;

    if (throttledBySuccess || throttledByAttempt) {
      // 剛抓過或剛失敗過：不重打上游，直接沿用既有快照並標記 stale
      stale = true;
    } else {
      lastAttemptAt = now.getTime();
      const rows = await fetchCpcRetailPrices({ fetchImpl: options.fetchImpl });
      if (rows.length > 0) {
        await fuelPriceRepository.upsertFuelPrices(pool, rows);
        fetchedAt = now;
      } else {
        stale = true;
      }
    }
  }

  const prices = await fuelPriceRepository.getEffectivePrices(pool, date, CPC_SOURCE);

  return {
    prices,
    stale,
    fetched_at: fetchedAt ? fetchedAt.toISOString() : null,
  };
}

export const fuelPriceService = {
  getDailyPrices,
  refreshPrices,
  needsRefresh,
};
