import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb, insertVehicle, shiftDate, TEST_USER_ID, OTHER_USER_ID } from '../helpers/testDb.js';
import {
  recurringExpenseRepository,
  RECURRING_CATEGORIES,
  VALID_RECURRING_CATEGORY_SET,
} from '../../src/repositories/recurringExpenseRepository.js';
import { NotFoundError } from '../../src/repositories/errors.js';
import { getTaiwanToday } from '../../src/handlers/handleError.js';

let ctx;
beforeEach(async () => {
  ctx = await createTestDb();
});
afterEach(async () => {
  await ctx.db.close();
});

describe('recurringExpenseRepository', () => {
  it('RECURRING_CATEGORIES 包含全部 6 個類別（含 other）', () => {
    expect(RECURRING_CATEGORIES).toHaveLength(6);
    expect(RECURRING_CATEGORIES.map((c) => c.category)).toEqual([
      'license_tax',
      'road_maintenance_fee',
      'inspection',
      'compulsory_insurance',
      'liability_insurance',
      'other',
    ]);
    expect(VALID_RECURRING_CATEGORY_SET.has('other')).toBe(true);
  });

  it('create 接受 category other 且 amount 為 number', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const row = await recurringExpenseRepository.create(pool, TEST_USER_ID, vehicleId, {
      category: 'other',
      title: '異動登記費',
      amount: 350,
      paid_date: '2025-06-01',
      coverage_start_date: '2025-06-01',
      coverage_end_date: '2026-05-31',
      notes: null,
    });
    expect(row.category).toBe('other');
    expect(row.amount).toBe(350);
    expect(row.paid_date).toBe('2025-06-01');
    expect(row.coverage_end_date).toBe('2026-05-31');
  });

  it('list 可依 category other 篩選', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    await recurringExpenseRepository.create(pool, TEST_USER_ID, vehicleId, {
      category: 'license_tax', title: '牌照稅', amount: 5000,
      paid_date: '2025-04-01', coverage_start_date: '2025-04-01', coverage_end_date: '2026-03-31',
    });
    await recurringExpenseRepository.create(pool, TEST_USER_ID, vehicleId, {
      category: 'other', title: '其他規費', amount: 100,
      paid_date: '2025-05-01', coverage_start_date: '2025-05-01', coverage_end_date: '2026-04-30',
    });
    const otherRows = await recurringExpenseRepository.list(pool, TEST_USER_ID, vehicleId, 'other');
    expect(otherRows).toHaveLength(1);
    expect(otherRows[0].category).toBe('other');
    const allRows = await recurringExpenseRepository.list(pool, TEST_USER_ID, vehicleId, '');
    expect(allRows).toHaveLength(2);
  });

  it('getLatestStatus 回傳固定 6 類，無紀錄時全部 unset', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const status = await recurringExpenseRepository.getLatestStatus(pool, TEST_USER_ID, vehicleId);
    expect(status).toHaveLength(6);
    expect(status.map((s) => s.category)).toContain('other');
    expect(status.every((s) => s.status === 'unset')).toBe(true);
  });

  it('getLatestStatus 依 coverage_end_date 計算 good / due_soon / overdue', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const today = getTaiwanToday();
    const base = { paid_date: today, notes: null };

    await recurringExpenseRepository.create(pool, TEST_USER_ID, vehicleId, {
      ...base, category: 'license_tax', title: '牌照稅', amount: 5000,
      coverage_start_date: today, coverage_end_date: shiftDate(today, 10),
    });
    await recurringExpenseRepository.create(pool, TEST_USER_ID, vehicleId, {
      ...base, category: 'inspection', title: '定期檢驗', amount: 300,
      coverage_start_date: shiftDate(today, -60), coverage_end_date: shiftDate(today, -5),
    });
    await recurringExpenseRepository.create(pool, TEST_USER_ID, vehicleId, {
      ...base, category: 'compulsory_insurance', title: '強制險', amount: 2000,
      coverage_start_date: today, coverage_end_date: shiftDate(today, 100),
    });
    await recurringExpenseRepository.create(pool, TEST_USER_ID, vehicleId, {
      ...base, category: 'other', title: '其他', amount: 50,
      coverage_start_date: today, coverage_end_date: shiftDate(today, 45),
    });

    const status = await recurringExpenseRepository.getLatestStatus(pool, TEST_USER_ID, vehicleId);
    const byCat = Object.fromEntries(status.map((s) => [s.category, s]));

    expect(byCat.license_tax.status).toBe('due_soon');
    expect(byCat.license_tax.days_remaining).toBe(10);
    expect(byCat.inspection.status).toBe('overdue');
    expect(byCat.inspection.days_remaining).toBe(-5);
    expect(byCat.compulsory_insurance.status).toBe('good');
    expect(byCat.compulsory_insurance.days_remaining).toBe(100);
    expect(byCat.other.status).toBe('good');
    expect(byCat.other.days_remaining).toBe(45);
    expect(byCat.road_maintenance_fee.status).toBe('unset');
    expect(byCat.license_tax.latest_record_id).toBeTypeOf('number');
    expect(byCat.license_tax.last_paid_date).toBe(today);
  });

  it('getLatestStatus 同類別取最新一筆（coverage_end_date 最新）', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const today = getTaiwanToday();
    await recurringExpenseRepository.create(pool, TEST_USER_ID, vehicleId, {
      category: 'license_tax', title: '舊筆', amount: 100,
      paid_date: '2024-04-01', coverage_start_date: '2024-04-01', coverage_end_date: '2025-03-31',
    });
    const newer = await recurringExpenseRepository.create(pool, TEST_USER_ID, vehicleId, {
      category: 'license_tax', title: '新筆', amount: 200,
      paid_date: today, coverage_start_date: today, coverage_end_date: shiftDate(today, 200),
    });
    const status = await recurringExpenseRepository.getLatestStatus(pool, TEST_USER_ID, vehicleId);
    const lt = status.find((s) => s.category === 'license_tax');
    expect(lt.latest_record_id).toBe(newer.id);
    expect(lt.title).toBe('新筆');
  });

  it('create 指定 sync_as_registration_date 時更新車輛行照發照日', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    await recurringExpenseRepository.create(pool, TEST_USER_ID, vehicleId, {
      category: 'license_tax', title: '牌照稅', amount: 5000,
      paid_date: '2025-06-01', coverage_start_date: '2025-06-01', coverage_end_date: '2026-05-31',
      sync_as_registration_date: '2025-06-01',
    });
    const vRes = await pool.query(
      `SELECT to_char(registration_date, 'YYYY-MM-DD') AS d FROM "Vehicles" WHERE id = $1;`,
      [vehicleId]
    );
    expect(vRes.rows[0].d).toBe('2025-06-01');
  });

  it('update 修改欄位、delete 刪除紀錄', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const row = await recurringExpenseRepository.create(pool, TEST_USER_ID, vehicleId, {
      category: 'other', title: '原始標題', amount: 100,
      paid_date: '2025-06-01', coverage_start_date: '2025-06-01', coverage_end_date: '2026-05-31',
    });
    const updated = await recurringExpenseRepository.update(pool, TEST_USER_ID, row.id, {
      title: '新標題', amount: 250,
    });
    expect(updated.title).toBe('新標題');
    expect(updated.amount).toBe(250);
    await recurringExpenseRepository.delete(pool, TEST_USER_ID, row.id);
    await expect(recurringExpenseRepository.getByID(pool, TEST_USER_ID, row.id)).rejects.toThrow(NotFoundError);
  });

  it('對他人車輛的操作拋出 NotFoundError', async () => {
    const { pool } = ctx;
    const otherVehicleId = await insertVehicle(pool, OTHER_USER_ID);
    await expect(recurringExpenseRepository.list(pool, TEST_USER_ID, otherVehicleId)).rejects.toThrow(NotFoundError);
    await expect(recurringExpenseRepository.getLatestStatus(pool, TEST_USER_ID, otherVehicleId)).rejects.toThrow(NotFoundError);
    await expect(recurringExpenseRepository.create(pool, TEST_USER_ID, otherVehicleId, {
      category: 'other', title: 'x', amount: 1,
      paid_date: '2025-06-01', coverage_start_date: '2025-06-01', coverage_end_date: '2026-05-31',
    })).rejects.toThrow(NotFoundError);
  });
});