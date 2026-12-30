import { NotFoundError, syncVehicleMileage } from './errors.js';

export const modificationRepository = {
  async listModifications(pool, userId, vehicleId) {
    const vRes = await pool.query(
      `SELECT 1 FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }

    const res = await pool.query(
      `SELECT 
        id, vehicle_id, item_name, category, brand, model,
        purchase_price, install_price,
        to_char(purchase_date, 'YYYY-MM-DD') AS purchase_date,
        to_char(install_date, 'YYYY-MM-DD') AS install_date,
        install_mileage, shop_name, note, created_at, updated_at
      FROM "Modifications"
      WHERE vehicle_id = $1
      ORDER BY COALESCE(install_date, purchase_date) DESC NULLS LAST, id DESC;`,
      [vehicleId]
    );
    return res.rows;
  },

  async getDetails(pool, userId, modificationId) {
    const modRes = await pool.query(
      `SELECT 
        m.id, m.vehicle_id, m.item_name, m.category, m.brand, m.model,
        m.purchase_price, m.install_price,
        to_char(m.purchase_date, 'YYYY-MM-DD') AS purchase_date,
        to_char(m.install_date, 'YYYY-MM-DD') AS install_date,
        m.install_mileage, m.shop_name, m.note, m.created_at, m.updated_at
      FROM "Modifications" m
      JOIN "Vehicles" v ON m.vehicle_id = v.id
      WHERE m.id = $1 AND v.user_id = $2;`,
      [modificationId, userId]
    );
    if (modRes.rowCount === 0) {
      throw new NotFoundError('改裝品不存在');
    }

    const photosRes = await pool.query(
      `SELECT id, modification_id, url, sort_order, photo_type, created_at
       FROM "ModificationPhotos"
       WHERE modification_id = $1
       ORDER BY sort_order ASC, id ASC;`,
      [modificationId]
    );
    const setsRes = await pool.query(
      `SELECT 
        s.id, s.modification_id, s.name,
        to_char(s.recorded_date, 'YYYY-MM-DD') AS recorded_date,
        s.mileage, s.is_current, s.note, s.created_at, s.updated_at,
        COALESCE(
          (SELECT json_agg(
            json_build_object(
              'id', ms.id,
              'setting_set_id', ms.setting_set_id,
              'setting_name', ms.setting_name,
              'setting_value', ms.setting_value,
              'unit', ms.unit,
              'created_at', ms.created_at,
              'updated_at', ms.updated_at
            ) ORDER BY ms.id ASC
          )
          FROM "ModificationSettings" ms WHERE ms.setting_set_id = s.id),
          '[]'::json
        ) AS settings
      FROM "ModificationSettingSets" s
      WHERE s.modification_id = $1
      ORDER BY s.is_current DESC, s.id ASC;`,
      [modificationId]
    );

    return {
      ...modRes.rows[0],
      photos: photosRes.rows,
      setting_sets: setsRes.rows,
    };
  },

  async createModification(pool, userId, vehicleId, req) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const vRes = await client.query(
        `SELECT 1 FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
        [vehicleId, userId]
      );
      if (vRes.rowCount === 0) {
        throw new NotFoundError('車輛不存在');
      }

      const res = await client.query(
        `INSERT INTO "Modifications" (
          vehicle_id, item_name, category, brand, model,
          purchase_price, install_price, purchase_date, install_date,
          install_mileage, shop_name, note
        ) VALUES ($1, $2, $3::modification_category, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        RETURNING 
          id, vehicle_id, item_name, category, brand, model,
          purchase_price, install_price,
          to_char(purchase_date, 'YYYY-MM-DD') AS purchase_date,
          to_char(install_date, 'YYYY-MM-DD') AS install_date,
          install_mileage, shop_name, note, created_at, updated_at;`,
        [
          vehicleId,
          req.item_name,
          req.category,
          req.brand ?? null,
          req.model ?? null,
          req.purchase_price ?? null,
          req.install_price ?? null,
          req.purchase_date ?? null,
          req.install_date ?? null,
          req.install_mileage ?? null,
          req.shop_name ?? null,
          req.note ?? null,
        ]
      );
      const mod = res.rows[0];

      await syncVehicleMileage(client, vehicleId, userId);
      await client.query('COMMIT');
      return mod;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async updateModification(pool, userId, modificationId, req) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ownerRes = await client.query(
        `SELECT m.vehicle_id FROM "Modifications" m JOIN "Vehicles" v ON m.vehicle_id = v.id WHERE m.id = $1 AND v.user_id = $2;`,
        [modificationId, userId]
      );
      if (ownerRes.rowCount === 0) {
        throw new NotFoundError('改裝品不存在');
      }
      const vehicleId = ownerRes.rows[0].vehicle_id;

      const fields = [];
      const values = [];
      let idx = 1;
      for (const key of [
        'item_name', 'category', 'brand', 'model',
        'purchase_price', 'install_price', 'purchase_date', 'install_date',
        'install_mileage', 'shop_name', 'note',
      ]) {
        if (req[key] !== undefined) {
          fields.push(key === 'category' ? `category = $${idx++}::modification_category` : `${key} = $${idx++}`);
          values.push(req[key]);
        }
      }

      if (fields.length > 0) {
        fields.push(`updated_at = now()`);
        values.push(modificationId);
        await client.query(`UPDATE "Modifications" SET ${fields.join(', ')} WHERE id = $${idx};`, values);
        await syncVehicleMileage(client, vehicleId, userId);
      }

      const res = await client.query(
        `SELECT 
          id, vehicle_id, item_name, category, brand, model,
          purchase_price, install_price,
          to_char(purchase_date, 'YYYY-MM-DD') AS purchase_date,
          to_char(install_date, 'YYYY-MM-DD') AS install_date,
          install_mileage, shop_name, note, created_at, updated_at
        FROM "Modifications" WHERE id = $1;`,
        [modificationId]
      );
      await client.query('COMMIT');
      return res.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async deleteModification(pool, userId, modificationId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(
        `DELETE FROM "Modifications" m USING "Vehicles" v WHERE m.id = $1 AND m.vehicle_id = v.id AND v.user_id = $2 RETURNING m.vehicle_id;`,
        [modificationId, userId]
      );
      if (res.rowCount === 0) {
        throw new NotFoundError('改裝品不存在');
      }
      await syncVehicleMileage(client, res.rows[0].vehicle_id, userId);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  /**
   * 批次新增改裝品照片 (支援 url, photo_type, sort_order)
   */
  async addPhotos(pool, userId, modificationId, photoItems) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ownerRes = await client.query(
        `SELECT 1 FROM "Modifications" m JOIN "Vehicles" v ON m.vehicle_id = v.id WHERE m.id = $1 AND v.user_id = $2;`,
        [modificationId, userId]
      );
      if (ownerRes.rowCount === 0) {
        throw new NotFoundError('改裝品不存在');
      }

      const sortRes = await client.query(
        `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM "ModificationPhotos" WHERE modification_id = $1;`,
        [modificationId]
      );
      let nextOrder = sortRes.rows[0].next_order;

      const photos = [];
      for (const item of photoItems) {
        const url = typeof item === 'string' ? item : item?.url;
        const photoType = typeof item === 'object' && item !== null ? (item.photo_type ?? null) : null;
        const sortOrder = typeof item === 'object' && item !== null && Number.isInteger(item.sort_order)
          ? item.sort_order
          : nextOrder++;
        if (!url) continue;

        const pRes = await client.query(
          `INSERT INTO "ModificationPhotos" (modification_id, url, sort_order, photo_type)
           VALUES ($1, $2, $3, $4)
           RETURNING id, modification_id, url, sort_order, photo_type, created_at;`,
          [modificationId, url, sortOrder, photoType]
        );
        photos.push(pRes.rows[0]);
      }
      await client.query('COMMIT');
      return photos;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async deletePhoto(pool, userId, photoId) {
    const res = await pool.query(
      `DELETE FROM "ModificationPhotos" mp
       USING "Modifications" m, "Vehicles" v
       WHERE mp.id = $1 AND mp.modification_id = m.id AND m.vehicle_id = v.id AND v.user_id = $2
       RETURNING mp.url;`,
      [photoId, userId]
    );
    if (res.rowCount === 0) {
      throw new NotFoundError('相片不存在');
    }
    return res.rows[0].url;
  },

  async createSettingSet(pool, userId, modificationId, req) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ownerRes = await client.query(
        `SELECT 1 FROM "Modifications" m JOIN "Vehicles" v ON m.vehicle_id = v.id WHERE m.id = $1 AND v.user_id = $2;`,
        [modificationId, userId]
      );
      if (ownerRes.rowCount === 0) {
        throw new NotFoundError('改裝品不存在');
      }

      if (req.is_current) {
        await client.query(`UPDATE "ModificationSettingSets" SET is_current = false WHERE modification_id = $1;`, [modificationId]);
      }

      const res = await client.query(
        `INSERT INTO "ModificationSettingSets" (modification_id, name, recorded_date, mileage, is_current, note)
         VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5, $6)
         RETURNING id, modification_id, name, to_char(recorded_date, 'YYYY-MM-DD') AS recorded_date, mileage, is_current, note, created_at, updated_at;`,
        [modificationId, req.name, req.recorded_date ?? null, req.mileage ?? null, req.is_current ?? false, req.note ?? null]
      );
      const set = res.rows[0];
      const settings = [];

      if (Array.isArray(req.settings)) {
        for (const item of req.settings) {
          const sRes = await client.query(
            `INSERT INTO "ModificationSettings" (setting_set_id, setting_name, setting_value, unit)
             VALUES ($1, $2, $3, $4)
             RETURNING id, setting_set_id, setting_name, setting_value, unit, created_at, updated_at;`,
            [set.id, item.setting_name, item.setting_value, item.unit ?? null]
          );
          settings.push(sRes.rows[0]);
        }
      }

      await client.query('COMMIT');
      return { ...set, settings };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async setCurrentSettingSet(pool, userId, modificationId, setId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ownerRes = await client.query(
        `SELECT 1 FROM "Modifications" m JOIN "Vehicles" v ON m.vehicle_id = v.id WHERE m.id = $1 AND v.user_id = $2;`,
        [modificationId, userId]
      );
      if (ownerRes.rowCount === 0) {
        throw new NotFoundError('改裝品不存在');
      }

      await client.query(`UPDATE "ModificationSettingSets" SET is_current = false WHERE modification_id = $1;`, [modificationId]);
      const res = await client.query(
        `UPDATE "ModificationSettingSets" SET is_current = true, updated_at = now() WHERE id = $1 AND modification_id = $2
         RETURNING id, modification_id, name, to_char(recorded_date, 'YYYY-MM-DD') AS recorded_date, mileage, is_current, note, created_at, updated_at;`,
        [setId, modificationId]
      );
      if (res.rowCount === 0) {
        throw new NotFoundError('設定組不存在');
      }
      await client.query('COMMIT');
      return res.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async updateSettingSet(pool, userId, modificationId, setId, req) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ownerRes = await client.query(
        `SELECT 1 FROM "Modifications" m JOIN "Vehicles" v ON m.vehicle_id = v.id WHERE m.id = $1 AND v.user_id = $2;`,
        [modificationId, userId]
      );
      if (ownerRes.rowCount === 0) {
        throw new NotFoundError('改裝品不存在');
      }

      const fields = [];
      const values = [];
      let idx = 1;
      for (const key of ['name', 'recorded_date', 'mileage', 'note']) {
        if (req[key] !== undefined) {
          fields.push(`${key} = $${idx++}`);
          values.push(req[key]);
        }
      }
      if (fields.length > 0) {
        fields.push(`updated_at = now()`);
        values.push(setId, modificationId);
        const uRes = await client.query(
          `UPDATE "ModificationSettingSets" SET ${fields.join(', ')} WHERE id = $${idx++} AND modification_id = $${idx}
           RETURNING id;`,
          values
        );
        if (uRes.rowCount === 0) {
          throw new NotFoundError('設定組不存在');
        }
      }

      if (Array.isArray(req.settings)) {
        await client.query(`DELETE FROM "ModificationSettings" WHERE setting_set_id = $1;`, [setId]);
        for (const item of req.settings) {
          await client.query(
            `INSERT INTO "ModificationSettings" (setting_set_id, setting_name, setting_value, unit)
             VALUES ($1, $2, $3, $4);`,
            [setId, item.setting_name, item.setting_value, item.unit ?? null]
          );
        }
      }

      const res = await client.query(
        `SELECT id, modification_id, name, to_char(recorded_date, 'YYYY-MM-DD') AS recorded_date, mileage, is_current, note, created_at, updated_at
         FROM "ModificationSettingSets" WHERE id = $1 AND modification_id = $2;`,
        [setId, modificationId]
      );
      if (res.rowCount === 0) {
        throw new NotFoundError('設定組不存在');
      }
      const settingsRes = await client.query(
        `SELECT id, setting_set_id, setting_name, setting_value, unit, created_at, updated_at
         FROM "ModificationSettings" WHERE setting_set_id = $1 ORDER BY id ASC;`,
        [setId]
      );
      await client.query('COMMIT');
      return { ...res.rows[0], settings: settingsRes.rows };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  /**
   * 刪除設定組；若刪除的是 is_current，自動將最新剩餘一組提升為 is_current (對齊 4fd5cee Go)
   */
  async deleteSettingSet(pool, userId, modificationId, setId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const delRes = await client.query(
        `DELETE FROM "ModificationSettingSets" s
         USING "Modifications" m, "Vehicles" v
         WHERE s.id = $1 AND s.modification_id = $2 AND m.id = s.modification_id AND m.vehicle_id = v.id AND v.user_id = $3
         RETURNING s.is_current;`,
        [setId, modificationId, userId]
      );
      if (delRes.rowCount === 0) {
        throw new NotFoundError('設定組不存在');
      }

      if (delRes.rows[0].is_current) {
        await client.query(
          `UPDATE "ModificationSettingSets"
           SET is_current = true, updated_at = now()
           WHERE id = (
             SELECT id FROM "ModificationSettingSets"
             WHERE modification_id = $1
             ORDER BY created_at DESC, id DESC
             LIMIT 1
           );`,
          [modificationId]
        );
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  /**
   * 複製設定組；保留來源設定組之 recorded_date (對齊 4fd5cee Go)
   */
  async cloneSettingSet(pool, userId, modificationId, setId, newName) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const origRes = await client.query(
        `SELECT s.id, s.name, to_char(s.recorded_date, 'YYYY-MM-DD') AS recorded_date, s.mileage, s.note
         FROM "ModificationSettingSets" s
         JOIN "Modifications" m ON s.modification_id = m.id
         JOIN "Vehicles" v ON m.vehicle_id = v.id
         WHERE s.id = $1 AND s.modification_id = $2 AND v.user_id = $3;`,
        [setId, modificationId, userId]
      );
      if (origRes.rowCount === 0) {
        throw new NotFoundError('設定組不存在');
      }
      const orig = origRes.rows[0];
      const clonedName = (typeof newName === 'string' && newName.trim().length > 0) ? newName.trim() : `${orig.name} (Copy)`;

      const res = await client.query(
        `INSERT INTO "ModificationSettingSets" (modification_id, name, recorded_date, mileage, is_current, note)
         VALUES ($1, $2, $3::date, $4, false, $5)
         RETURNING id, modification_id, name, to_char(recorded_date, 'YYYY-MM-DD') AS recorded_date, mileage, is_current, note, created_at, updated_at;`,
        [modificationId, clonedName, orig.recorded_date, orig.mileage, orig.note]
      );
      const newSet = res.rows[0];

      await client.query(
        `INSERT INTO "ModificationSettings" (setting_set_id, setting_name, setting_value, unit)
         SELECT $1, setting_name, setting_value, unit
         FROM "ModificationSettings"
         WHERE setting_set_id = $2;`,
        [newSet.id, setId]
      );

      const settingsRes = await client.query(
        `SELECT id, setting_set_id, setting_name, setting_value, unit, created_at, updated_at
         FROM "ModificationSettings" WHERE setting_set_id = $1 ORDER BY id ASC;`,
        [newSet.id]
      );
      await client.query('COMMIT');
      return { ...newSet, settings: settingsRes.rows };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },
};
