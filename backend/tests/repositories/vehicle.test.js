import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb, insertVehicle, TEST_USER_ID, OTHER_USER_ID } from '../helpers/testDb.js';
import { vehicleRepository } from '../../src/repositories/vehicleRepository.js';
import { NotFoundError } from '../../src/repositories/errors.js';

let ctx;
beforeEach(async () => {
  ctx = await createTestDb();
});
afterEach(async () => {
  await ctx.db.close();
});

describe('vehicleRepository', () => {
  it('createVehicle 附照片時第一張自動為封面', async () => {
    const { pool } = ctx;
    const vehicle = await vehicleRepository.createVehicle(pool, TEST_USER_ID, {
      brand: 'Honda', model: 'Fit', vehicle_type: 'car',
      initial_mileage: 1000, current_mileage: 1000, purchase_price: 300000,
      photo_urls: ['https://img/1.jpg', 'https://img/2.jpg'],
    });
    expect(vehicle.id).toBeTypeOf('number');
    expect(vehicle.initial_mileage).toBe(1000);
    expect(vehicle.purchase_price).toBe(300000);

    const detail = await vehicleRepository.getVehicleByID(pool, TEST_USER_ID, vehicle.id);
    expect(detail.photos).toHaveLength(2);
    expect(detail.photos[0].is_cover).toBe(true);
    expect(detail.photos[1].is_cover).toBe(false);
  });

  it('addPhoto 無封面時自動設為封面', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const photo = await vehicleRepository.addPhoto(pool, TEST_USER_ID, vehicleId, 'https://img/a.jpg');
    expect(photo.is_cover).toBe(true);
  });

  it('addPhoto 明確指定封面時降級舊封面', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    await vehicleRepository.addPhoto(pool, TEST_USER_ID, vehicleId, 'https://img/a.jpg');
    const second = await vehicleRepository.addPhoto(pool, TEST_USER_ID, vehicleId, 'https://img/b.jpg', true);
    expect(second.is_cover).toBe(true);
    const photos = await vehicleRepository.listPhotos(pool, TEST_USER_ID, vehicleId);
    expect(photos.filter((p) => p.is_cover)).toHaveLength(1);
    expect(photos.find((p) => p.id === second.id).is_cover).toBe(true);
    expect(photos.find((p) => p.url === 'https://img/a.jpg').is_cover).toBe(false);
  });

  it('setCoverPhoto 推選指定照片為封面', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const p1 = await vehicleRepository.addPhoto(pool, TEST_USER_ID, vehicleId, 'https://img/a.jpg');
    const p2 = await vehicleRepository.addPhoto(pool, TEST_USER_ID, vehicleId, 'https://img/b.jpg');
    const promoted = await vehicleRepository.setCoverPhoto(pool, TEST_USER_ID, vehicleId, p2.id);
    expect(promoted.is_cover).toBe(true);
    const photos = await vehicleRepository.listPhotos(pool, TEST_USER_ID, vehicleId);
    expect(photos.find((p) => p.id === p1.id).is_cover).toBe(false);
  });

  it('刪除封面照片時依 sort_order 推選下一張為封面', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const p1 = await vehicleRepository.addPhoto(pool, TEST_USER_ID, vehicleId, 'https://img/a.jpg');
    await vehicleRepository.addPhoto(pool, TEST_USER_ID, vehicleId, 'https://img/b.jpg');
    await vehicleRepository.addPhoto(pool, TEST_USER_ID, vehicleId, 'https://img/c.jpg');
    await vehicleRepository.deletePhoto(pool, TEST_USER_ID, vehicleId, p1.id);
    const photos = await vehicleRepository.listPhotos(pool, TEST_USER_ID, vehicleId);
    expect(photos).toHaveLength(2);
    const covers = photos.filter((p) => p.is_cover);
    expect(covers).toHaveLength(1);
    expect(covers[0].url).toBe('https://img/b.jpg');
  });

  it('刪除不存在的照片拋出 NotFoundError', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    await expect(vehicleRepository.deletePhoto(pool, TEST_USER_ID, vehicleId, 999999)).rejects.toThrow(NotFoundError);
  });

  it('updateVehicle 無法修改 initial_mileage 但可更新 current_mileage', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID, {
      initial_mileage: 1000, current_mileage: 1000,
    });
    const updated = await vehicleRepository.updateVehicle(pool, TEST_USER_ID, vehicleId, {
      initial_mileage: 9999, current_mileage: 2000, model: '新型號',
    });
    expect(updated.initial_mileage).toBe(1000);
    expect(updated.current_mileage).toBe(2000);
    expect(updated.model).toBe('新型號');
  });

  it('syncMileage 將 current_mileage 提升至最高紀錄里程', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID, {
      initial_mileage: 100, current_mileage: 100,
    });
    await pool.query(
      `INSERT INTO "Refuels" (vehicle_id, refuel_date, mileage, volume, total_cost, fuel_type)
       VALUES ($1, '2025-01-01', 15000, 10, 300, 'gasoline_95'::fuel_type);`,
      [vehicleId]
    );
    await pool.query(
      `INSERT INTO "MaintenanceRecords" (vehicle_id, record_type, item_name, service_date, mileage, cost)
       VALUES ($1, 'maintenance'::maintenance_record_type, '換機油', '2025-02-01', 12000, 500);`,
      [vehicleId]
    );
    const result = await vehicleRepository.syncMileage(pool, TEST_USER_ID, vehicleId);
    expect(result).toEqual({ success: true });
    const detail = await vehicleRepository.getVehicleByID(pool, TEST_USER_ID, vehicleId);
    expect(detail.current_mileage).toBe(15000);
  });

  it('listVehicles 回傳 cover_url', async () => {
    const { pool } = ctx;
    const vehicle = await vehicleRepository.createVehicle(pool, TEST_USER_ID, {
      brand: 'Suzuki', model: 'VitrA',
      photo_urls: ['https://img/cover.jpg', 'https://img/other.jpg'],
    });
    const list = await vehicleRepository.listVehicles(pool, TEST_USER_ID);
    expect(list).toHaveLength(1);
    expect(list[0].cover_url).toBe('https://img/cover.jpg');
    expect(list[0].id).toBe(vehicle.id);
  });

  it('deleteVehicle 連動刪除照片', async () => {
    const { pool } = ctx;
    const vehicle = await vehicleRepository.createVehicle(pool, TEST_USER_ID, {
      brand: 'KTM', model: '390', vehicle_type: 'motorcycle',
      photo_urls: ['https://img/a.jpg'],
    });
    await vehicleRepository.deleteVehicle(pool, TEST_USER_ID, vehicle.id);
    await expect(vehicleRepository.getVehicleByID(pool, TEST_USER_ID, vehicle.id)).rejects.toThrow(NotFoundError);
    const pRes = await pool.query(
      `SELECT COUNT(*)::int AS n FROM "VehiclePhotos" WHERE vehicle_id = $1;`,
      [vehicle.id]
    );
    expect(pRes.rows[0].n).toBe(0);
  });

  it('他人車輛拋出 NotFoundError', async () => {
    const { pool } = ctx;
    const otherVehicleId = await insertVehicle(pool, OTHER_USER_ID);
    await expect(vehicleRepository.getVehicleByID(pool, TEST_USER_ID, otherVehicleId)).rejects.toThrow(NotFoundError);
    await expect(vehicleRepository.updateVehicle(pool, TEST_USER_ID, otherVehicleId, { model: 'x' })).rejects.toThrow(NotFoundError);
    await expect(vehicleRepository.deleteVehicle(pool, TEST_USER_ID, otherVehicleId)).rejects.toThrow(NotFoundError);
  });
});