import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb, insertVehicle, TEST_USER_ID, OTHER_USER_ID } from '../helpers/testDb.js';
import { analyticsRepository } from '../../src/repositories/analyticsRepository.js';
import { NotFoundError } from '../../src/repositories/errors.js';
import { getTaiwanNowParts } from '../../src/handlers/handleError.js';

let ctx;
beforeEach(async () => {
  ctx = await createTestDb();
});
afterEach(async () => {
  await ctx.db.close();
});

describe('analyticsRepository', () => {
  it('計算總成本、分類明細、每公里成本與補零月度趨勢', async () => {
    const { pool } = ctx;
    const { todayStr } = getTaiwanNowParts();
    const vehicleId = await insertVehicle(pool, TEST_USER_ID, {
      initial_mileage: 10000, current_mileage: 11000,
      purchase_price: 500000, purchase_date: '2020-01-01',
    });

    await pool.query(
      `INSERT INTO "Refuels" (vehicle_id, refuel_date, mileage, volume, price_per_unit, total_cost, fuel_type)
       VALUES ($1, $2, 10500, 20, 30, 1000, 'gasoline_95'::fuel_type);`,
      [vehicleId, todayStr]
    );
    await pool.query(
      `INSERT INTO "MaintenanceRecords" (vehicle_id, record_type, item_name, service_date, mileage, cost)
       VALUES ($1, 'maintenance'::maintenance_record_type, '機油', $2, 10600, 500);`,
      [vehicleId, todayStr]
    );
    await pool.query(
      `INSERT INTO "MaintenanceRecords" (vehicle_id, record_type, item_name, service_date, mileage, cost)
       VALUES ($1, 'repair'::maintenance_record_type, '修復', $2, 10700, 300);`,
      [vehicleId, todayStr]
    );
    await pool.query(
      `INSERT INTO "Modifications" (vehicle_id, item_name, category, purchase_price, install_price, purchase_date, install_date, install_mileage)
       VALUES ($1, '避震器', 'suspension'::modification_category, 200, 100, $2, $2, 10800);`,
      [vehicleId, todayStr]
    );

    const result = await analyticsRepository.getCostAnalytics(pool, TEST_USER_ID, vehicleId, 3);

    expect(result.vehicle_id).toBe(vehicleId);
    expect(result.total_operational_cost).toBe(2100);
    expect(result.total_ownership_cost).toBe(502100);
    expect(result.total_distance_km).toBe(1000);
    expect(result.cost_per_km).toBe(2.1);
    expect(result.fuel_cost_per_km).toBe(1);
    expect(result.category_breakdown).toEqual({
      fuel: 1000, maintenance: 500, repair: 300, modification: 300, total: 2100,
    });

    expect(result.monthly_trend).toHaveLength(3);
    const last = result.monthly_trend[result.monthly_trend.length - 1];
    const { year, month } = getTaiwanNowParts();
    expect(last.year_month).toBe(`${year}-${String(month).padStart(2, '0')}`);
    expect(last.fuel).toBe(1000);
    expect(last.maintenance).toBe(500);
    expect(last.repair).toBe(300);
    expect(last.modification).toBe(300);
    expect(last.total).toBe(2100);

    expect(result.monthly_trend[0].total).toBe(0);
    expect(result.monthly_trend[0].fuel).toBe(0);
    expect(result.monthly_trend[1].total).toBe(0);
  });

  it('months=1 只回傳當月一個趨勢點', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const result = await analyticsRepository.getCostAnalytics(pool, TEST_USER_ID, vehicleId, 1);
    expect(result.monthly_trend).toHaveLength(1);
  });

  it('months 參數 clamp 至 1-60', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const zero = await analyticsRepository.getCostAnalytics(pool, TEST_USER_ID, vehicleId, 0);
    expect(zero.monthly_trend).toHaveLength(1);
    const huge = await analyticsRepository.getCostAnalytics(pool, TEST_USER_ID, vehicleId, 100);
    expect(huge.monthly_trend).toHaveLength(60);
  });

  it('里程差距為 0 時每公里成本為 null', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID, {
      initial_mileage: 5000, current_mileage: 5000,
    });
    const result = await analyticsRepository.getCostAnalytics(pool, TEST_USER_ID, vehicleId, 12);
    expect(result.total_distance_km).toBe(0);
    expect(result.cost_per_km).toBeNull();
    expect(result.fuel_cost_per_km).toBeNull();
  });

  it('無購車價時持有成本為 null', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID, { purchase_price: null });
    const result = await analyticsRepository.getCostAnalytics(pool, TEST_USER_ID, vehicleId, 12);
    expect(result.total_ownership_cost).toBeNull();
    expect(result.total_operational_cost).toBe(0);
  });

  it('他人車輛拋出 NotFoundError', async () => {
    const { pool } = ctx;
    const otherVehicleId = await insertVehicle(pool, OTHER_USER_ID);
    await expect(analyticsRepository.getCostAnalytics(pool, TEST_USER_ID, otherVehicleId, 12)).rejects.toThrow(NotFoundError);
  });
});