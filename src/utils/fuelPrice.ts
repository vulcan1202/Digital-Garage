import { FuelPriceQuote, FuelType } from '../types/database';

/**
 * 中油油價自動帶入 — 純函式決策邏輯（不依賴 React Native，可獨立 Jest 測試）
 */

export type FuelPriceMode = 'auto' | 'manual';

export type FuelPriceStatus = 'loading' | 'official' | 'offline' | 'unavailable' | 'manual';

export type CachedFuelPriceSnapshot = {
  cachedAt: string;
  date: string;
  prices: FuelPriceQuote[];
};

/** 離線快取牌價最長可自動帶入的天數（油價每週調整，超過即視為過期） */
export const OFFLINE_PRICE_MAX_AGE_DAYS = 7;

/** 新增加油時可套用牌價的油品（對應中油零售油品；hybrid / electric / other 不跟隨車輛設定） */
const REFUELABLE_FUEL_TYPES: ReadonlyArray<FuelType> = [
  'gasoline_92',
  'gasoline_95',
  'gasoline_98',
  'diesel',
  'premium_diesel',
];

export const DEFAULT_REFUEL_FUEL_TYPE: FuelType = 'gasoline_98';

/**
 * 依車輛設定決定新增加油的預設油品
 * 車輛 fuel_type 屬於可加油品時沿用，其餘（hybrid/electric/other/null）維持既有預設 98
 */
export function resolveDefaultFuelType(vehicleFuelType?: FuelType | null): FuelType {
  if (vehicleFuelType && REFUELABLE_FUEL_TYPES.includes(vehicleFuelType)) {
    return vehicleFuelType;
  }
  return DEFAULT_REFUEL_FUEL_TYPE;
}

/** 牌價顯示字串：去掉多餘小數 0（34.70 -> "34.7"、30 -> "30"） */
export function formatFuelPrice(price: number): string {
  if (!Number.isFinite(price)) return '';
  return Number(price.toFixed(2)).toString();
}

function daysBetween(fromDate: string, toDate: string): number {
  const from = Date.parse(`${fromDate}T00:00:00Z`);
  const to = Date.parse(`${toDate}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return NaN;
  return Math.round((to - from) / 86400000);
}

/**
 * 判斷單一報價是否可套用於指定加油日期
 * - 牌價生效日不得晚於加油日期（未來價防呆）
 * - 離線快取時另限制與生效日差距 < maxAgeDays（預設 7 天），避免套用過期舊價
 */
export function isQuoteApplicable(
  quote: FuelPriceQuote | null | undefined,
  refuelDate: string,
  options: { offline?: boolean; maxAgeDays?: number } = {}
): boolean {
  if (!quote || !quote.effective_date || !refuelDate) return false;
  if (quote.effective_date > refuelDate) return false;

  if (options.offline) {
    const age = daysBetween(quote.effective_date, refuelDate);
    const maxAgeDays = options.maxAgeDays ?? OFFLINE_PRICE_MAX_AGE_DAYS;
    if (!Number.isFinite(age) || age >= maxAgeDays) return false;
  }
  return true;
}

export type ResolveFuelPriceInput = {
  mode: FuelPriceMode;
  fuelType: FuelType;
  refuelDate: string;
  isFetching: boolean;
  /** 查價結果（線上回應或 hook 的離線快取 fallback），尚未取得時為 undefined/null */
  quotes?: FuelPriceQuote[] | null;
  /** 是否來自離線快取 */
  fromCache?: boolean;
};

export type ResolvedFuelPriceState = {
  status: FuelPriceStatus;
  /** 可帶入單價欄位的字串；null 代表無牌價可帶入（loading / manual 時呼叫端不得更動欄位） */
  priceText: string | null;
  effectiveDate: string | null;
  fromCache: boolean;
};

/**
 * 決定單價欄位最終狀態（自動牌價 / 離線快取 / 載入中 / 查無油價 / 手動覆寫）
 */
export function resolveFuelPriceState(input: ResolveFuelPriceInput): ResolvedFuelPriceState {
  const { mode, fuelType, refuelDate, isFetching, quotes, fromCache = false } = input;

  if (mode === 'manual') {
    return { status: 'manual', priceText: null, effectiveDate: null, fromCache: false };
  }

  if (Array.isArray(quotes)) {
    const quote = quotes.find(
      (q) => q.fuel_type === fuelType && isQuoteApplicable(q, refuelDate, { offline: fromCache })
    );
    if (quote) {
      return {
        status: fromCache ? 'offline' : 'official',
        priceText: formatFuelPrice(quote.price_per_unit),
        effectiveDate: quote.effective_date,
        fromCache,
      };
    }
  }

  if (isFetching && !quotes) {
    return { status: 'loading', priceText: null, effectiveDate: null, fromCache: false };
  }

  return { status: 'unavailable', priceText: null, effectiveDate: null, fromCache: false };
}
