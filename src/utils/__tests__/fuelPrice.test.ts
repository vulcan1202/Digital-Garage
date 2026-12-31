import {
  formatFuelPrice,
  isQuoteApplicable,
  resolveDefaultFuelType,
  resolveFuelPriceState,
  OFFLINE_PRICE_MAX_AGE_DAYS,
} from '../fuelPrice';
import { getTaiwanTodayString } from '../taiwanDate';
import { FuelPriceQuote } from '../../types/database';

const QUOTES: FuelPriceQuote[] = [
  { fuel_type: 'gasoline_92', price_per_unit: 31.2, effective_date: '2026-12-28' },
  { fuel_type: 'gasoline_95', price_per_unit: 32.7, effective_date: '2026-12-28' },
  { fuel_type: 'gasoline_98', price_per_unit: 34.7, effective_date: '2026-12-28' },
  { fuel_type: 'diesel', price_per_unit: 29.9, effective_date: '2026-12-28' },
];

describe('resolveDefaultFuelType', () => {
  it('可加油品沿用車輛設定油品', () => {
    expect(resolveDefaultFuelType('gasoline_92')).toBe('gasoline_92');
    expect(resolveDefaultFuelType('gasoline_95')).toBe('gasoline_95');
    expect(resolveDefaultFuelType('gasoline_98')).toBe('gasoline_98');
    expect(resolveDefaultFuelType('diesel')).toBe('diesel');
    expect(resolveDefaultFuelType('premium_diesel')).toBe('premium_diesel');
  });

  it('hybrid／electric／other／空值維持既有預設 98', () => {
    expect(resolveDefaultFuelType('hybrid')).toBe('gasoline_98');
    expect(resolveDefaultFuelType('electric')).toBe('gasoline_98');
    expect(resolveDefaultFuelType('other')).toBe('gasoline_98');
    expect(resolveDefaultFuelType(null)).toBe('gasoline_98');
    expect(resolveDefaultFuelType(undefined)).toBe('gasoline_98');
  });
});

describe('formatFuelPrice', () => {
  it('去除多餘小數 0', () => {
    expect(formatFuelPrice(31.2)).toBe('31.2');
    expect(formatFuelPrice(34.7)).toBe('34.7');
    expect(formatFuelPrice(30)).toBe('30');
    expect(formatFuelPrice(29.95)).toBe('29.95');
    expect(formatFuelPrice(Number.NaN)).toBe('');
  });
});

describe('isQuoteApplicable', () => {
  const quote: FuelPriceQuote = { fuel_type: 'gasoline_95', price_per_unit: 32.7, effective_date: '2026-12-28' };

  it('線上報價：生效日 <= 加油日期才可套用', () => {
    expect(isQuoteApplicable(quote, '2026-12-28')).toBe(true);
    expect(isQuoteApplicable(quote, '2026-12-31')).toBe(true);
    expect(isQuoteApplicable(quote, '2026-12-27')).toBe(false);
  });

  it('離線快取：未來生效價一律擋掉（補登歷史日期防呆）', () => {
    expect(isQuoteApplicable(quote, '2026-12-20', { offline: true })).toBe(false);
    expect(isQuoteApplicable(quote, '2026-12-28', { offline: true })).toBe(true);
  });

  it('離線快取：與生效日差距 >= 7 天視為過期', () => {
    expect(OFFLINE_PRICE_MAX_AGE_DAYS).toBe(7);
    expect(isQuoteApplicable(quote, '2027-01-03', { offline: true })).toBe(true); // 6 天
    expect(isQuoteApplicable(quote, '2027-01-04', { offline: true })).toBe(false); // 7 天
    expect(isQuoteApplicable(quote, '2027-01-10', { offline: true, maxAgeDays: 14 })).toBe(true);
  });

  it('缺值或非法日期回傳 false', () => {
    expect(isQuoteApplicable(null, '2026-12-31')).toBe(false);
    expect(isQuoteApplicable(undefined, '2026-12-31')).toBe(false);
    expect(isQuoteApplicable(quote, '')).toBe(false);
  });
});

describe('resolveFuelPriceState', () => {
  const base = {
    mode: 'auto' as const,
    fuelType: 'gasoline_95' as const,
    refuelDate: '2026-12-31',
    isFetching: false,
    quotes: QUOTES,
    fromCache: false,
  };

  it('自動模式 + 有牌價 -> official 並帶入格式化價格與生效日', () => {
    expect(resolveFuelPriceState(base)).toEqual({
      status: 'official',
      priceText: '32.7',
      effectiveDate: '2026-12-28',
      fromCache: false,
    });
  });

  it('手動模式即使有牌價也不覆蓋（status=manual）', () => {
    expect(resolveFuelPriceState({ ...base, mode: 'manual' })).toEqual({
      status: 'manual',
      priceText: null,
      effectiveDate: null,
      fromCache: false,
    });
  });

  it('首次載入中（尚無 quotes）-> loading，呼叫端不得改單價', () => {
    expect(
      resolveFuelPriceState({ ...base, quotes: undefined, isFetching: true })
    ).toEqual({ status: 'loading', priceText: null, effectiveDate: null, fromCache: false });
  });

  it('已載入但該油品無牌價（electric／premium_diesel／other）-> unavailable', () => {
    for (const fuelType of ['electric', 'premium_diesel', 'other'] as const) {
      expect(resolveFuelPriceState({ ...base, fuelType })).toEqual({
        status: 'unavailable',
        priceText: null,
        effectiveDate: null,
        fromCache: false,
      });
    }
  });

  it('防禦性：線上報價生效日晚於加油日期 -> unavailable', () => {
    expect(resolveFuelPriceState({ ...base, refuelDate: '2026-12-27' }).status).toBe('unavailable');
  });

  it('離線快取且 effective_date <= refuelDate 且在 7 天內 -> offline（fromCache=true）', () => {
    expect(resolveFuelPriceState({ ...base, refuelDate: '2026-12-30', fromCache: true })).toEqual({
      status: 'offline',
      priceText: '32.7',
      effectiveDate: '2026-12-28',
      fromCache: true,
    });
  });

  it('離線快取套用到生效日之前的日期（補登上個月）-> unavailable', () => {
    expect(resolveFuelPriceState({ ...base, refuelDate: '2026-11-15', fromCache: true }).status).toBe(
      'unavailable'
    );
  });

  it('離線快取差距 >= 7 天 -> unavailable', () => {
    expect(resolveFuelPriceState({ ...base, refuelDate: '2027-01-04', fromCache: true }).status).toBe(
      'unavailable'
    );
  });

  it('已有 quotes 且背景 refetch（isFetching=true）仍回傳 official', () => {
    expect(resolveFuelPriceState({ ...base, isFetching: true }).status).toBe('official');
  });

  it('查詢完成但無任何報價（後端降級空陣列）-> unavailable', () => {
    expect(resolveFuelPriceState({ ...base, quotes: [] })).toEqual({
      status: 'unavailable',
      priceText: null,
      effectiveDate: null,
      fromCache: false,
    });
  });

  it('無快取且抓取失敗（isFetching=false、quotes=undefined）-> unavailable', () => {
    expect(resolveFuelPriceState({ ...base, quotes: undefined, isFetching: false }).status).toBe(
      'unavailable'
    );
  });
});

describe('getTaiwanTodayString', () => {
  it('以 UTC+8 跨日為準', () => {
    expect(getTaiwanTodayString(new Date('2026-12-31T15:59:59Z'))).toBe('2026-12-31');
    expect(getTaiwanTodayString(new Date('2026-12-31T16:00:00Z'))).toBe('2027-01-01');
  });
});
