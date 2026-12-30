import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb, insertVehicle, TEST_USER_ID, OTHER_USER_ID } from '../helpers/testDb.js';
import { maintenanceRepository } from '../../src/repositories/maintenanceRepository.js';
import { vehicleRepository } from '../../src/repositories/vehicleRepository.js';
import { NotFoundError } from '../../src/repositories/errors.js';

let ctx;
beforeEach(async () => {
  ctx = await createTestDb();
});
afterEach(async () => {
  await ctx.db.close();
});

describe('maintenanceRepository', () => {
  it('createMaintenance 支援 record_type repair 與 photo_urls，並同步車輛里程', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID, { initial_mileage: 0, current_mileage: 0 });
    const rec = await maintenanceRepository.createMaintenance(pool, TEST_USER_ID, vehicleId, {
      record_type: 'repair', item_name: '換煞車片', service_date: '2025-03-01',
      mileage: 6000, cost: 1200, shop_name: '車庫', note: null,
      photo_urls: ['https://img/a.jpg'],
    });
    expect(rec.record_type).toBe('repair');
    expect(rec.item_name).toBe('換煞車片');
    expect(rec.service_date).toBe('2025-03-01');
    expect(rec.cost).toBe(1200);
    expect(rec.photos).toHaveLength(1);
    expect(rec.photos[0].maintenance_record_id).toBe(rec.id);

    const v = await vehicleRepository.getVehicleByID(pool, TEST_USER_ID, vehicleId);
    expect(v.current_mileage).toBe(6000);
  });

  it('listMaintenance 回傳 photos JSON 陣列', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    await maintenanceRepository.createMaintenance(pool, TEST_USER_ID, vehicleId, {
      item_name: '換機油', service_date: '2025-02-01', mileage: 5000, cost: 500,
      photo_urls: ['https://img/1.jpg', 'https://img/2.jpg'],
    });
    const list = await maintenanceRepository.listMaintenance(pool, TEST_USER_ID, vehicleId);
    expect(list).toHaveLength(1);
    expect(Array.isArray(list[0].photos)).toBe(true);
    expect(list[0].photos).toHaveLength(2);
    expect(list[0].photos[0].url).toBe('https://img/1.jpg');
    expect(list[0].photos[0].sort_order).toBe(0);
    expect(list[0].photos[1].sort_order).toBe(1);
  });

  it('addPhotos 依序附加 sort_order', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const rec = await maintenanceRepository.createMaintenance(pool, TEST_USER_ID, vehicleId, {
      item_name: '換機油', service_date: '2025-02-01', mileage: 5000, cost: 500,
      photo_urls: ['https://img/1.jpg'],
    });
    const added = await maintenanceRepository.addPhotos(pool, TEST_USER_ID, rec.id, [
      'https://img/2.jpg', 'https://img/3.jpg',
    ]);
    expect(added).toHaveLength(2);
    expect(added[0].sort_order).toBe(1);
    expect(added[1].sort_order).toBe(2);
  });

  it('deletePhoto 回傳 url，不存在時拋出 NotFoundError', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const rec = await maintenanceRepository.createMaintenance(pool, TEST_USER_ID, vehicleId, {
      item_name: '換機油', service_date: '2025-02-01', mileage: 5000, cost: 500,
      photo_urls: ['https://img/1.jpg'],
    });
    const url = await maintenanceRepository.deletePhoto(pool, TEST_USER_ID, rec.photos[0].id);
    expect(url).toBe('https://img/1.jpg');
    await expect(maintenanceRepository.deletePhoto(pool, TEST_USER_ID, 999999)).rejects.toThrow(NotFoundError);
  });

  it('刪除最高里程紀錄後 current_mileage 降為次高', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID, { initial_mileage: 0, current_mileage: 0 });
    const rec1 = await maintenanceRepository.createMaintenance(pool, TEST_USER_ID, vehicleId, {
      item_name: '大修', service_date: '2025-01-01', mileage: 15000, cost: 2000,
    });
    await maintenanceRepository.createMaintenance(pool, TEST_USER_ID, vehicleId, {
      item_name: '小保養', service_date: '2025-02-01', mileage: 12000, cost: 500,
    });
    let v = await vehicleRepository.getVehicleByID(pool, TEST_USER_ID, vehicleId);
    expect(v.current_mileage).toBe(15000);

    await maintenanceRepository.deleteMaintenance(pool, TEST_USER_ID, rec1.id);
    v = await vehicleRepository.getVehicleByID(pool, TEST_USER_ID, vehicleId);
    expect(v.current_mileage).toBe(12000);
  });

  it('updateMaintenance 更新欄位', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const rec = await maintenanceRepository.createMaintenance(pool, TEST_USER_ID, vehicleId, {
      item_name: '換機油', service_date: '2025-02-01', mileage: 5000, cost: 500,
    });
    const updated = await maintenanceRepository.updateMaintenance(pool, TEST_USER_ID, rec.id, {
      cost: 800, shop_name: '保養廠',
    });
    expect(updated.cost).toBe(800);
    expect(updated.shop_name).toBe('保養廠');
    expect(updated.item_name).toBe('換機油');
  });

  it('deleteMaintenance 刪除不存在紀錄拋出 NotFoundError', async () => {
    const { pool } = ctx;
    await expect(maintenanceRepository.deleteMaintenance(pool, TEST_USER_ID, 999999)).rejects.toThrow(NotFoundError);
  });

  it('他人紀錄拋出 NotFoundError', async () => {
    const { pool } = ctx;
    const otherVehicleId = await insertVehicle(pool, OTHER_USER_ID);
    await expect(maintenanceRepository.listMaintenance(pool, TEST_USER_ID, otherVehicleId)).rejects.toThrow(NotFoundError);
    await expect(maintenanceRepository.createMaintenance(pool, TEST_USER_ID, otherVehicleId, {
      item_name: 'x', service_date: '2025-01-01', mileage: 100,
    })).rejects.toThrow(NotFoundError);
  });
});