import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb, insertVehicle, TEST_USER_ID, OTHER_USER_ID } from '../helpers/testDb.js';
import { reminderRepository } from '../../src/repositories/reminderRepository.js';
import { NotFoundError } from '../../src/repositories/errors.js';
import { getTaiwanToday } from '../../src/handlers/handleError.js';

let ctx;
beforeEach(async () => {
  ctx = await createTestDb();
});
afterEach(async () => {
  await ctx.db.close();
});

describe('reminderRepository', () => {
  it('createReminder 與 listReminders 回傳 schema 對齊欄位', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const created = await reminderRepository.createReminder(pool, TEST_USER_ID, vehicleId, {
      item_name: '機油更換', interval_km: 1000, interval_months: 6,
      base_mileage: 10000, base_date: '2025-01-01',
    });
    expect(created.item_name).toBe('機油更換');
    expect(created.interval_km).toBe(1000);
    expect(created.interval_months).toBe(6);
    expect(created.base_mileage).toBe(10000);
    expect(created.base_date).toBe('2025-01-01');
    expect(created.status).toBe('active');

    const list = await reminderRepository.listReminders(pool, TEST_USER_ID, vehicleId);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(created.id);
  });

  it('completeReminder 只更新 last_completed_* 不觸碰 base_*', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const reminder = await reminderRepository.createReminder(pool, TEST_USER_ID, vehicleId, {
      item_name: '換機油', interval_km: 1000, base_mileage: 10000, base_date: '2025-01-01',
    });
    const recRes = await pool.query(
      `INSERT INTO "MaintenanceRecords" (vehicle_id, record_type, item_name, service_date, mileage, cost)
       VALUES ($1, 'maintenance'::maintenance_record_type, '換機油', '2025-06-15', 11000, 500) RETURNING id;`,
      [vehicleId]
    );
    const recordId = recRes.rows[0].id;

    const updated = await reminderRepository.completeReminder(pool, TEST_USER_ID, reminder.id, {
      completed_mileage: 11000, completed_date: '2025-06-15', maintenance_record_id: recordId,
    });
    expect(updated.last_completed_mileage).toBe(11000);
    expect(updated.last_completed_date).toBe('2025-06-15');
    expect(updated.last_maintenance_record_id).toBe(recordId);
    expect(updated.base_mileage).toBe(10000);
    expect(updated.base_date).toBe('2025-01-01');
  });

  it('completeReminder 未指定日期時預設為今日', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const reminder = await reminderRepository.createReminder(pool, TEST_USER_ID, vehicleId, {
      item_name: '定期檢驗', interval_months: 12,
    });
    const updated = await reminderRepository.completeReminder(pool, TEST_USER_ID, reminder.id, {
      completed_mileage: 5000,
    });
    expect(updated.last_completed_date).toBe(getTaiwanToday());
    expect(updated.last_completed_mileage).toBe(5000);
  });

  it('syncBaseFromMaintenance 更新提醒基準並回傳 status ok', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const recRes = await pool.query(
      `INSERT INTO "MaintenanceRecords" (vehicle_id, record_type, item_name, service_date, mileage, cost)
       VALUES ($1, 'maintenance'::maintenance_record_type, '換機油', '2025-07-01', 12000, 500) RETURNING id;`,
      [vehicleId]
    );
    const recordId = recRes.rows[0].id;
    await reminderRepository.createReminder(pool, TEST_USER_ID, vehicleId, {
      item_name: '換機油', interval_km: 1000, base_mileage: 10000, base_date: '2025-01-01',
      last_maintenance_record_id: recordId,
    });

    const result = await reminderRepository.syncBaseFromMaintenance(pool, TEST_USER_ID, recordId, 12000, '2025-07-01');
    expect(result).toEqual({ status: 'ok' });

    const list = await reminderRepository.listReminders(pool, TEST_USER_ID, vehicleId);
    expect(list[0].base_mileage).toBe(12000);
    expect(list[0].base_date).toBe('2025-07-01');
  });

  it('syncBaseFromMaintenance 無日期時保持 base_date 不變', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const recRes = await pool.query(
      `INSERT INTO "MaintenanceRecords" (vehicle_id, record_type, item_name, service_date, mileage, cost)
       VALUES ($1, 'maintenance'::maintenance_record_type, '換機油', '2025-07-01', 12000, 500) RETURNING id;`,
      [vehicleId]
    );
    const recordId = recRes.rows[0].id;
    await reminderRepository.createReminder(pool, TEST_USER_ID, vehicleId, {
      item_name: '換機油', interval_km: 1000, base_mileage: 10000, base_date: '2025-01-01',
      last_maintenance_record_id: recordId,
    });
    await reminderRepository.syncBaseFromMaintenance(pool, TEST_USER_ID, recordId, 13000, null);
    const list = await reminderRepository.listReminders(pool, TEST_USER_ID, vehicleId);
    expect(list[0].base_mileage).toBe(13000);
    expect(list[0].base_date).toBe('2025-01-01');
  });

  it('syncBaseFromMaintenance 查無工單拋出 NotFoundError', async () => {
    const { pool } = ctx;
    await expect(
      reminderRepository.syncBaseFromMaintenance(pool, TEST_USER_ID, 999999, 100, '2025-01-01')
    ).rejects.toThrow(NotFoundError);
  });

  it('deleteReminder 刪除提醒', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const reminder = await reminderRepository.createReminder(pool, TEST_USER_ID, vehicleId, {
      item_name: '換機油', interval_km: 1000,
    });
    await reminderRepository.deleteReminder(pool, TEST_USER_ID, reminder.id);
    const list = await reminderRepository.listReminders(pool, TEST_USER_ID, vehicleId);
    expect(list).toHaveLength(0);
    await expect(reminderRepository.deleteReminder(pool, TEST_USER_ID, reminder.id)).rejects.toThrow(NotFoundError);
  });

  it('他人車輛拋出 NotFoundError', async () => {
    const { pool } = ctx;
    const otherVehicleId = await insertVehicle(pool, OTHER_USER_ID);
    await expect(reminderRepository.listReminders(pool, TEST_USER_ID, otherVehicleId)).rejects.toThrow(NotFoundError);
    await expect(reminderRepository.createReminder(pool, TEST_USER_ID, otherVehicleId, {
      item_name: 'x', interval_km: 100,
    })).rejects.toThrow(NotFoundError);
  });
});