import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb, insertVehicle, TEST_USER_ID, OTHER_USER_ID } from '../helpers/testDb.js';
import { timelineRepository } from '../../src/repositories/timelineRepository.js';
import { NotFoundError } from '../../src/repositories/errors.js';

let ctx;
beforeEach(async () => {
  ctx = await createTestDb();
});
afterEach(async () => {
  await ctx.db.close();
});

async function seedAllEvents(pool, userId) {
  const vehicleId = await insertVehicle(pool, userId, {
    brand: 'Yamaha', model: 'Cygnus', purchase_date: '2020-06-01',
    purchase_price: 500000, initial_mileage: 100, current_mileage: 6500,
  });

  const refRes = await pool.query(
    `INSERT INTO "Refuels" (vehicle_id, refuel_date, mileage, volume, price_per_unit, total_cost, fuel_type)
     VALUES ($1, '2025-01-15', 5000, 10, 30, 300, 'gasoline_95'::fuel_type) RETURNING id;`,
    [vehicleId]
  );
  const maintRes = await pool.query(
    `INSERT INTO "MaintenanceRecords" (vehicle_id, record_type, item_name, service_date, mileage, cost, note)
     VALUES ($1, 'maintenance'::maintenance_record_type, '機油更換', '2025-02-10', 5500, 800, NULL) RETURNING id;`,
    [vehicleId]
  );
  const repairRes = await pool.query(
    `INSERT INTO "MaintenanceRecords" (vehicle_id, record_type, item_name, service_date, mileage, cost, note)
     VALUES ($1, 'repair'::maintenance_record_type, '換煞車片', '2025-03-05', 6000, 1200, '前輪來令片') RETURNING id;`,
    [vehicleId]
  );
  const modRes = await pool.query(
    `INSERT INTO "Modifications" (vehicle_id, item_name, category, purchase_price, install_price, purchase_date, install_date, install_mileage, note)
     VALUES ($1, '排氣管', 'exhaust'::modification_category, 8000, 2000, '2025-04-01', '2025-04-10', 6500, '可調阀门') RETURNING id;`,
    [vehicleId]
  );
  const recRes = await pool.query(
    `INSERT INTO "RecurringExpenses" (vehicle_id, category, title, amount, paid_date, coverage_start_date, coverage_end_date, notes)
     VALUES ($1, 'license_tax'::recurring_expense_category, '牌照稅', 5000, '2025-04-01', '2025-04-01', '2026-03-31', NULL) RETURNING id;`,
    [vehicleId]
  );

  return {
    vehicleId,
    refuelId: refRes.rows[0].id,
    maintId: maintRes.rows[0].id,
    repairId: repairRes.rows[0].id,
    modId: modRes.rows[0].id,
    recId: recRes.rows[0].id,
  };
}

describe('timelineRepository', () => {
  it('回傳全部 6 種事件類型且欄位形狀符合前端 VehicleTimelineRow', async () => {
    const { pool } = ctx;
    const ids = await seedAllEvents(pool, TEST_USER_ID);
    const rows = await timelineRepository.getTimeline(pool, TEST_USER_ID, ids.vehicleId, 50, 0);

    expect(rows).toHaveLength(6);

    for (const row of rows) {
      expect(row).toHaveProperty('vehicle_id');
      expect(row).toHaveProperty('event_type');
      expect(row).toHaveProperty('event_id');
      expect(row).toHaveProperty('event_date');
      expect(row).toHaveProperty('mileage');
      expect(row).toHaveProperty('cost');
      expect(row).toHaveProperty('title');
      expect(row).toHaveProperty('description');
      expect(row).toHaveProperty('created_at');
      expect(row.vehicle_id).toBe(ids.vehicleId);
    }

    const byType = Object.fromEntries(rows.map((r) => [r.event_type, r]));
    expect(Object.keys(byType).sort()).toEqual([
      'maintenance', 'modification', 'purchase', 'recurring_expense', 'refuel', 'repair',
    ]);

    // 購車入庫事件
    expect(byType.purchase.event_id).toBe(ids.vehicleId);
    expect(byType.purchase.title).toBe('Yamaha Cygnus 購入入庫');
    expect(byType.purchase.description).toContain('入庫基準里程: 100 KM');
    expect(byType.purchase.mileage).toBe(100);
    expect(byType.purchase.cost).toBe(500000);
    expect(byType.purchase.event_date).toBe('2020-06-01');

    // 加油事件：title 為 fuel_type 文字
    expect(byType.refuel.event_id).toBe(ids.refuelId);
    expect(byType.refuel.title).toBe('gasoline_95');
    expect(byType.refuel.cost).toBe(300);
    expect(byType.refuel.description).toBeNull();

    // 保養/維修依 record_type 拆分
    expect(byType.maintenance.event_id).toBe(ids.maintId);
    expect(byType.maintenance.title).toBe('機油更換');
    expect(byType.maintenance.description).toBeNull();
    expect(byType.repair.event_id).toBe(ids.repairId);
    expect(byType.repair.description).toBe('前輪來令片');

    // 改裝事件：cost = purchase_price + install_price，日期優先安裝日
    expect(byType.modification.event_id).toBe(ids.modId);
    expect(byType.modification.cost).toBe(10000);
    expect(byType.modification.mileage).toBe(6500);
    expect(byType.modification.event_date).toBe('2025-04-10');

    // 週期規費事件：mileage 為 NULL
    expect(byType.recurring_expense.event_id).toBe(ids.recId);
    expect(byType.recurring_expense.mileage).toBeNull();
    expect(byType.recurring_expense.cost).toBe(5000);
  });

  it('依 event_date 降序排序', async () => {
    const { pool } = ctx;
    const ids = await seedAllEvents(pool, TEST_USER_ID);
    const rows = await timelineRepository.getTimeline(pool, TEST_USER_ID, ids.vehicleId, 50, 0);
    const dates = rows.map((r) => r.event_date);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(rows[0].event_date).toBe('2025-04-10');
    expect(rows[rows.length - 1].event_date).toBe('2020-06-01');
  });

  it('支援 limit 與 offset 分頁', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    for (const d of ['2025-01-01', '2025-02-01', '2025-03-01']) {
      await pool.query(
        `INSERT INTO "Refuels" (vehicle_id, refuel_date, mileage, volume, total_cost, fuel_type)
         VALUES ($1, $2, 100, 5, 100, 'gasoline_92'::fuel_type);`,
        [vehicleId, d]
      );
    }
    const page1 = await timelineRepository.getTimeline(pool, TEST_USER_ID, vehicleId, 2, 0);
    expect(page1).toHaveLength(2);
    expect(page1[0].event_date).toBe('2025-03-01');
    const page2 = await timelineRepository.getTimeline(pool, TEST_USER_ID, vehicleId, 2, 2);
    expect(page2).toHaveLength(1);
    expect(page2[0].event_date).toBe('2025-01-01');
  });

  it('他人車輛拋出 NotFoundError', async () => {
    const { pool } = ctx;
    const otherVehicleId = await insertVehicle(pool, OTHER_USER_ID);
    await expect(timelineRepository.getTimeline(pool, TEST_USER_ID, otherVehicleId)).rejects.toThrow(NotFoundError);
  });
});