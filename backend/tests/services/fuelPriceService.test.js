import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createTestDb } from '../helpers/testDb.js';
import { fuelPriceRepository } from '../../src/repositories/fuelPriceRepository.js';
import {
  getDailyPrices,
  refreshPrices,
  needsRefresh,
  resetRefreshThrottle,
  REFRESH_THROTTLE_MS,
} from '../../src/services/fuelPriceService.js';

let ctx;

function rawRow(productName, price, rocDate) {
  return {
    型別名稱: '汽柴油零售',
    產品名稱: productName,
    計價單位: '元/ 公升',
    參考牌價_金額: price,
    牌價生效日期: rocDate,
  };
}

function buildRawFixture(rocDate = '1151228') {
  return [
    rawRow('98無鉛汽油', 34.7, rocDate),
    rawRow('95無鉛汽油', 32.7, rocDate),
    rawRow('92無鉛汽油', 31.2, rocDate),
    rawRow('超級柴油', 29.9, rocDate),
  ];
}

function okFetch(raw) {
  return vi.fn(async () => ({ ok: true, json: async () => raw }));
}

function failingFetch() {
  return vi.fn(async () => {
    throw new TypeError('fetch failed');
  });
}

const NOW = new Date('2026-12-31T04:00:00Z'); // 台灣時間 2026-12-31 12:00

beforeEach(async () => {
  ctx = await createTestDb();
  resetRefreshThrottle();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(async () => {
  await ctx.db.close();
  vi.restoreAllMocks();
});

describe('fuelPriceService.needsRefresh', () => {
  it('無資料需要刷新', () => {
    expect(needsRefresh({ latestEffectiveDate: null }, '2026-12-31')).toBe(true);
  });

  it('未滿 7 天不刷新、滿 7 天（含週一當天）刷新', () => {
    expect(needsRefresh({ latestEffectiveDate: '2026-12-28' }, '2026-12-31')).toBe(false);
    expect(needsRefresh({ latestEffectiveDate: '2026-12-25' }, '2026-12-31')).toBe(false); // 6 天
    expect(needsRefresh({ latestEffectiveDate: '2026-12-24' }, '2026-12-31')).toBe(true); // 7 天
    expect(needsRefresh({ latestEffectiveDate: '2026-12-21' }, '2026-12-28')).toBe(true); // 週一對上週一
  });
});

describe('fuelPriceService.getDailyPrices', () => {
  it('空表時抓取中油並 upsert，回傳 4 種油品且 stale=false', async () => {
    const fetchImpl = okFetch(buildRawFixture());
    const result = await getDailyPrices(ctx.pool, '2026-12-31', { now: NOW, fetchImpl });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(result.stale).toBe(false);
    expect(result.fetched_at).toBe(NOW.toISOString());
    expect(result.prices).toHaveLength(4);
    expect(result.prices.find((p) => p.fuel_type === 'gasoline_95')).toEqual({
      fuel_type: 'gasoline_95',
      price_per_unit: 32.7,
      effective_date: '2026-12-28',
    });
  });

  it('空表且抓取失敗：降級回空陣列與 stale=true，不拋錯', async () => {
    const result = await getDailyPrices(ctx.pool, '2026-12-31', { now: NOW, fetchImpl: failingFetch() });
    expect(result).toEqual({ prices: [], stale: true, fetched_at: null });
  });

  it('資料新鮮（生效日 3 天內）時不呼叫上游', async () => {
    const fetchImpl = okFetch(buildRawFixture());
    await fuelPriceRepository.upsertFuelPrices(ctx.pool, [
      { source: 'cpc', fuel_type: 'gasoline_95', price_per_unit: 32.7, effective_date: '2026-12-28' },
    ]);
    await ctx.pool.query(`UPDATE "FuelPrices" SET fetched_at = $1;`, [NOW]);

    const result = await getDailyPrices(ctx.pool, '2026-12-31', { now: NOW, fetchImpl });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result.stale).toBe(false);
    expect(result.prices).toHaveLength(1);
    expect(result.fetched_at).toBe(NOW.toISOString());
  });

  it('資料過舊且抓取失敗：回傳舊快照並標記 stale，節流內不重複打上游', async () => {
    const mondayNow = new Date('2026-12-28T04:00:00Z'); // 台灣時間 2026-12-28（距生效日 7 天）
    await fuelPriceRepository.upsertFuelPrices(ctx.pool, [
      { source: 'cpc', fuel_type: 'gasoline_95', price_per_unit: 32.7, effective_date: '2026-12-21' },
    ]);
    await ctx.pool.query(`UPDATE "FuelPrices" SET fetched_at = $1;`, [new Date(mondayNow.getTime() - REFRESH_THROTTLE_MS * 2)]);

    const fetchImpl = failingFetch();

    const first = await getDailyPrices(ctx.pool, '2026-12-28', { now: mondayNow, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(first.stale).toBe(true);
    expect(first.prices[0].price_per_unit).toBe(32.7);

    const second = await getDailyPrices(ctx.pool, '2026-12-28', {
      now: new Date(mondayNow.getTime() + 60 * 1000),
      fetchImpl,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1); // 嘗試節流生效
    expect(second.stale).toBe(true);
    expect(second.prices[0].price_per_unit).toBe(32.7);
  });

  it('資料過舊且抓取成功：寫入新一週牌價並回傳新價', async () => {
    const mondayNow = new Date('2026-12-28T04:00:00Z');
    await fuelPriceRepository.upsertFuelPrices(ctx.pool, [
      { source: 'cpc', fuel_type: 'gasoline_95', price_per_unit: 32.7, effective_date: '2026-12-21' },
    ]);
    await ctx.pool.query(`UPDATE "FuelPrices" SET fetched_at = $1;`, [new Date(mondayNow.getTime() - REFRESH_THROTTLE_MS * 2)]);

    const rawNewWeek = buildRawFixture('1151228'); // 2026-12-28 生效
    const fetchImpl = okFetch(rawNewWeek);

    const result = await getDailyPrices(ctx.pool, '2026-12-28', { now: mondayNow, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(result.stale).toBe(false);
    expect(result.prices.find((p) => p.fuel_type === 'gasoline_95').effective_date).toBe('2026-12-28');

    // 舊的一週仍保留（歷史快照）
    const history = await ctx.pool.query(`SELECT COUNT(*)::int AS cnt FROM "FuelPrices" WHERE fuel_type = 'gasoline_95';`);
    expect(history.rows[0].cnt).toBe(2);
  });

  it('最近 60 分鐘內成功抓取過：即使生效日偏舊也不再打上游，標記 stale', async () => {
    const mondayNow = new Date('2026-12-28T04:00:00Z');
    await fuelPriceRepository.upsertFuelPrices(ctx.pool, [
      { source: 'cpc', fuel_type: 'gasoline_95', price_per_unit: 32.7, effective_date: '2026-12-21' },
    ]);
    await ctx.pool.query(`UPDATE "FuelPrices" SET fetched_at = $1;`, [new Date(mondayNow.getTime() - 10 * 60 * 1000)]);

    const fetchImpl = okFetch(buildRawFixture('1151228'));
    const result = await getDailyPrices(ctx.pool, '2026-12-28', {
      now: mondayNow,
      fetchImpl,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result.stale).toBe(true);
  });
});

describe('fuelPriceService.refreshPrices (cron)', () => {
  it('強制抓取並 upsert，回傳 refreshed=true 與筆數', async () => {
    const fetchImpl = okFetch(buildRawFixture());
    const result = await refreshPrices(ctx.pool, { now: NOW, fetchImpl });
    expect(result).toEqual({ refreshed: true, upserted: 4 });

    const prices = await fuelPriceRepository.getEffectivePrices(ctx.pool, '2026-12-31');
    expect(prices).toHaveLength(4);
  });

  it('抓取失敗時回傳 refreshed=false 且不影響既有資料', async () => {
    await fuelPriceRepository.upsertFuelPrices(ctx.pool, [
      { source: 'cpc', fuel_type: 'gasoline_95', price_per_unit: 32.7, effective_date: '2026-12-28' },
    ]);
    const result = await refreshPrices(ctx.pool, { now: NOW, fetchImpl: failingFetch() });
    expect(result).toEqual({ refreshed: false, upserted: 0 });

    const prices = await fuelPriceRepository.getEffectivePrices(ctx.pool, '2026-12-31');
    expect(prices).toHaveLength(1);
    expect(prices[0].price_per_unit).toBe(32.7);
  });
});
