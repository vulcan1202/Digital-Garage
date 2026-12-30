import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb, insertVehicle, TEST_USER_ID, OTHER_USER_ID } from '../helpers/testDb.js';
import { modificationRepository } from '../../src/repositories/modificationRepository.js';
import { vehicleRepository } from '../../src/repositories/vehicleRepository.js';
import { NotFoundError } from '../../src/repositories/errors.js';

let ctx;
beforeEach(async () => {
  ctx = await createTestDb();
});
afterEach(async () => {
  await ctx.db.close();
});

describe('modificationRepository', () => {
  it('createModification 以 install_mileage 同步車輛里程', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID, { initial_mileage: 0, current_mileage: 0 });
    const mod = await modificationRepository.createModification(pool, TEST_USER_ID, vehicleId, {
      item_name: '避震器', category: 'suspension',
      purchase_price: 5000, install_price: 2000,
      purchase_date: '2025-05-01', install_date: '2025-05-10', install_mileage: 8000,
    });
    expect(mod.category).toBe('suspension');
    expect(mod.purchase_price).toBe(5000);
    expect(mod.install_price).toBe(2000);
    expect(mod.install_date).toBe('2025-05-10');

    const v = await vehicleRepository.getVehicleByID(pool, TEST_USER_ID, vehicleId);
    expect(v.current_mileage).toBe(8000);
  });

  it('getDetails 回傳 photos 與 setting_sets', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const mod = await modificationRepository.createModification(pool, TEST_USER_ID, vehicleId, {
      item_name: '排氣管', category: 'exhaust', purchase_price: 8000,
    });
    const details = await modificationRepository.getDetails(pool, TEST_USER_ID, mod.id);
    expect(details.item_name).toBe('排氣管');
    expect(details.photos).toHaveLength(0);
    expect(details.setting_sets).toHaveLength(0);
  });

  it('createSettingSet 指定 is_current 時降級先前設定組', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const mod = await modificationRepository.createModification(pool, TEST_USER_ID, vehicleId, {
      item_name: 'ECU 調校', category: 'electronics',
    });
    const set1 = await modificationRepository.createSettingSet(pool, TEST_USER_ID, mod.id, {
      name: 'Stage 1', is_current: true, recorded_date: '2025-05-01',
      settings: [{ setting_name: 'Boost 值', setting_value: '1.2', unit: 'bar' }],
    });
    expect(set1.is_current).toBe(true);
    expect(set1.settings).toHaveLength(1);
    expect(set1.settings[0].setting_name).toBe('Boost 值');

    const set2 = await modificationRepository.createSettingSet(pool, TEST_USER_ID, mod.id, {
      name: 'Stage 2', is_current: true, recorded_date: '2025-06-01',
      settings: [{ setting_name: 'Boost 值', setting_value: '1.5', unit: 'bar' }],
    });
    expect(set2.is_current).toBe(true);

    const details = await modificationRepository.getDetails(pool, TEST_USER_ID, mod.id);
    expect(details.setting_sets).toHaveLength(2);
    const s1 = details.setting_sets.find((s) => s.id === set1.id);
    const s2 = details.setting_sets.find((s) => s.id === set2.id);
    expect(s1.is_current).toBe(false);
    expect(s2.is_current).toBe(true);
    expect(details.setting_sets[0].id).toBe(set2.id);
  });

  it('刪除 is_current 設定組時依 created_at DESC, id DESC 推選最新剩餘組', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const mod = await modificationRepository.createModification(pool, TEST_USER_ID, vehicleId, {
      item_name: '調校', category: 'engine',
    });
    const set1 = await modificationRepository.createSettingSet(pool, TEST_USER_ID, mod.id, { name: 'A', is_current: true });
    const set2 = await modificationRepository.createSettingSet(pool, TEST_USER_ID, mod.id, { name: 'B' });
    const set3 = await modificationRepository.createSettingSet(pool, TEST_USER_ID, mod.id, { name: 'C' });

    await modificationRepository.deleteSettingSet(pool, TEST_USER_ID, mod.id, set1.id);
    const details = await modificationRepository.getDetails(pool, TEST_USER_ID, mod.id);
    expect(details.setting_sets).toHaveLength(2);
    const current = details.setting_sets.find((s) => s.is_current);
    expect(current.id).toBe(set3.id);
  });

  it('cloneSettingSet 預設名稱加 (Copy) 並複製細項', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const mod = await modificationRepository.createModification(pool, TEST_USER_ID, vehicleId, {
      item_name: 'ECU 調校', category: 'electronics',
    });
    const set1 = await modificationRepository.createSettingSet(pool, TEST_USER_ID, mod.id, {
      name: 'Stage 1', recorded_date: '2025-05-01', mileage: 5000,
      settings: [
        { setting_name: '點火提前角', setting_value: '10', unit: 'deg' },
        { setting_name: '空燃比', setting_value: '14.7', unit: null },
      ],
    });

    const cloned = await modificationRepository.cloneSettingSet(pool, TEST_USER_ID, mod.id, set1.id, undefined);
    expect(cloned.name).toBe('Stage 1 (Copy)');
    expect(cloned.is_current).toBe(false);
    expect(cloned.recorded_date).toBe('2025-05-01');
    expect(cloned.mileage).toBe(5000);
    expect(cloned.settings).toHaveLength(2);
    expect(cloned.settings.map((s) => s.setting_name)).toEqual(['點火提前角', '空燃比']);
  });

  it('cloneSettingSet 自訂名稱會 trim，空白時 fallback 為 (Copy)', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const mod = await modificationRepository.createModification(pool, TEST_USER_ID, vehicleId, {
      item_name: 'ECU 調校', category: 'electronics',
    });
    const set1 = await modificationRepository.createSettingSet(pool, TEST_USER_ID, mod.id, { name: 'Stage 1' });

    const trimmed = await modificationRepository.cloneSettingSet(pool, TEST_USER_ID, mod.id, set1.id, '  我的調校  ');
    expect(trimmed.name).toBe('我的調校');

    const blank = await modificationRepository.cloneSettingSet(pool, TEST_USER_ID, mod.id, set1.id, '   ');
    expect(blank.name).toBe('Stage 1 (Copy)');
  });

  it('addPhotos 支援物件（含 photo_type）與字串，deletePhoto 回傳 url', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const mod = await modificationRepository.createModification(pool, TEST_USER_ID, vehicleId, {
      item_name: '排氣管', category: 'exhaust',
    });
    const photos = await modificationRepository.addPhotos(pool, TEST_USER_ID, mod.id, [
      { url: 'https://img/before.jpg', photo_type: 'before' },
      'https://img/after.jpg',
    ]);
    expect(photos).toHaveLength(2);
    expect(photos[0].photo_type).toBe('before');
    expect(photos[1].photo_type).toBeNull();
    expect(photos[0].sort_order).toBe(0);
    expect(photos[1].sort_order).toBe(1);

    const details = await modificationRepository.getDetails(pool, TEST_USER_ID, mod.id);
    expect(details.photos).toHaveLength(2);

    const deletedUrl = await modificationRepository.deletePhoto(pool, TEST_USER_ID, photos[0].id);
    expect(deletedUrl).toBe('https://img/before.jpg');
    await expect(modificationRepository.deletePhoto(pool, TEST_USER_ID, 999999)).rejects.toThrow(NotFoundError);
  });

  it('deleteModification 連動刪除照片與設定組', async () => {
    const { pool } = ctx;
    const vehicleId = await insertVehicle(pool, TEST_USER_ID);
    const mod = await modificationRepository.createModification(pool, TEST_USER_ID, vehicleId, {
      item_name: '排氣管', category: 'exhaust',
    });
    await modificationRepository.addPhotos(pool, TEST_USER_ID, mod.id, ['https://img/a.jpg']);
    await modificationRepository.createSettingSet(pool, TEST_USER_ID, mod.id, { name: 'S1' });

    await modificationRepository.deleteModification(pool, TEST_USER_ID, mod.id);
    await expect(modificationRepository.getDetails(pool, TEST_USER_ID, mod.id)).rejects.toThrow(NotFoundError);

    const pRes = await pool.query(`SELECT COUNT(*)::int AS n FROM "ModificationPhotos" WHERE modification_id = $1;`, [mod.id]);
    const sRes = await pool.query(`SELECT COUNT(*)::int AS n FROM "ModificationSettingSets" WHERE modification_id = $1;`, [mod.id]);
    expect(pRes.rows[0].n).toBe(0);
    expect(sRes.rows[0].n).toBe(0);
  });

  it('他人改裝品拋出 NotFoundError', async () => {
    const { pool } = ctx;
    const otherVehicleId = await insertVehicle(pool, OTHER_USER_ID);
    await expect(
      modificationRepository.createModification(pool, TEST_USER_ID, otherVehicleId, {
        item_name: 'x', category: 'other',
      })
    ).rejects.toThrow(NotFoundError);
    await expect(modificationRepository.getDetails(pool, TEST_USER_ID, 999999)).rejects.toThrow(NotFoundError);
  });
});