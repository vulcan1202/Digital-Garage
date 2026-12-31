import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb } from '../helpers/testDb.js';
import { fuelPriceRepository } from '../../src/repositories/fuelPriceRepository.js';

let ctx;

beforeEach(async () => {
  ctx = await createTestDb();
});

afterEach(async () => {
  await ctx.db.close();
});

function priceRow(fuelType, price, effectiveDate, overrides = {}) {
  return {
    source: 'cpc',
    fuel_type: fuelType,
    price_per_unit: price,
    effective_date: effectiveDate,
    raw_product_name: fuelType,
    ...overrides,
  };
}

describe('fuelPriceRepository', () => {
  it('upsertFuelPrices 寫入 4 種油品並由 getEffectivePrices 取回', async () => {
    const { pool } = ctx;
    const count = await fuelPriceRepository.upsertFuelPrices(pool, [
      priceRow('gasoline_92', 31.2, '2026-12-28'),
      priceRow('gasoline_95', 32.7, '2026-12-28'),
      priceRow('gasoline_98', 34.7, '2026-12-28'),
      priceRow('diesel', 29.9, '2026-12-28'),
    ]);
    expect(count).toBe(4);

    const prices = await fuelPriceRepository.getEffectivePrices(pool, '2026-12-31');
    expect(prices).toHaveLength(4);
    // effective_date 必須是 YYYY-MM-DD 字串（不可被 pg 轉成 Date）
    expect(prices.every((p) => typeof p.effective_date === 'string')).toBe(true);
    const p95 = prices.find((p) => p.fuel_type === 'gasoline_95');
    expect(p95).toEqual({ fuel_type: 'gasoline_95', price_per_unit: 32.7, effective_date: '2026-12-28' });
  });

  it('upsert 冪等：同唯一鍵重複寫入更新價格且不產生重複列', async () => {
    const { pool } = ctx;
    await fuelPriceRepository.upsertFuelPrices(pool, [priceRow('gasoline_95', 32.7, '2026-12-28')]);
    await fuelPriceRepository.upsertFuelPrices(pool, [priceRow('gasoline_95', 33.0, '2026-12-28')]);

    const countRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM "FuelPrices";`);
    expect(countRes.rows[0].cnt).toBe(1);

    const prices = await fuelPriceRepository.getEffectivePrices(pool, '2026-12-31');
    expect(prices).toHaveLength(1);
    expect(prices[0].price_per_unit).toBe(33.0);
  });

  it('多週歷史取價：取 effective_date <= 查詢日 的最新一筆，忽略未生效價', async () => {
    const { pool } = ctx;
    await fuelPriceRepository.upsertFuelPrices(pool, [
      priceRow('gasoline_95', 32.7, '2026-12-21'),
      priceRow('gasoline_95', 33.0, '2026-12-28'),
      priceRow('gasoline_95', 33.5, '2027-01-04'),
    ]);

    const query = async (date) => {
      const rows = await fuelPriceRepository.getEffectivePrices(pool, date);
      return rows[0] ?? null;
    };

    expect((await query('2026-12-20'))).toBeNull();
    expect(await query('2026-12-21')).toEqual({ fuel_type: 'gasoline_95', price_per_unit: 32.7, effective_date: '2026-12-21' });
    expect(await query('2026-12-27')).toEqual({ fuel_type: 'gasoline_95', price_per_unit: 32.7, effective_date: '2026-12-21' });
    expect(await query('2026-12-28')).toEqual({ fuel_type: 'gasoline_95', price_per_unit: 33.0, effective_date: '2026-12-28' });
    expect(await query('2027-01-03')).toEqual({ fuel_type: 'gasoline_95', price_per_unit: 33.0, effective_date: '2026-12-28' });
    expect(await query('2027-01-04')).toEqual({ fuel_type: 'gasoline_95', price_per_unit: 33.5, effective_date: '2027-01-04' });
  });

  it('各油品獨立取最新價、不同 source 不互相干擾', async () => {
    const { pool } = ctx;
    await fuelPriceRepository.upsertFuelPrices(pool, [
      priceRow('gasoline_92', 31.2, '2026-12-28'),
      priceRow('diesel', 29.9, '2026-12-28'),
      priceRow('gasoline_92', 99.9, '2026-12-28', { source: 'other' }),
    ]);

    const prices = await fuelPriceRepository.getEffectivePrices(pool, '2026-12-31');
    expect(prices).toHaveLength(2);
    expect(prices.find((p) => p.fuel_type === 'gasoline_92').price_per_unit).toBe(31.2);
  });

  it('getPriceCoverage 回傳 <= today 之最新生效日與最近抓取時間', async () => {
    const { pool } = ctx;
    const empty = await fuelPriceRepository.getPriceCoverage(pool, '2026-12-31');
    expect(empty).toEqual({ latestEffectiveDate: null, lastFetchedAt: null });

    await fuelPriceRepository.upsertFuelPrices(pool, [
      priceRow('gasoline_95', 33.0, '2026-12-28'),
      priceRow('gasoline_95', 33.5, '2027-01-04'),
    ]);

    const coverage = await fuelPriceRepository.getPriceCoverage(pool, '2026-12-31');
    expect(coverage.latestEffectiveDate).toBe('2026-12-28');
    expect(coverage.lastFetchedAt).toBeTruthy();
    expect(new Date(coverage.lastFetchedAt).toString()).not.toBe('Invalid Date');
  });

  it('空輸入 upsert 不寫入', async () => {
    const { pool } = ctx;
    expect(await fuelPriceRepository.upsertFuelPrices(pool, [])).toBe(0);
    expect(await fuelPriceRepository.upsertFuelPrices(pool, null)).toBe(0);
    const prices = await fuelPriceRepository.getEffectivePrices(pool, '2026-12-31');
    expect(prices).toEqual([]);
  });
});
