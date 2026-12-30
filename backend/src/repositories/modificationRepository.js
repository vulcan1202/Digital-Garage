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
        id, vehicle_id, name, category, brand, model,
        to_char(install_date, 'YYYY-MM-DD') AS install_date,
        install_mileage, cost, status, notes, created_at, updated_at
      FROM "Modifications"
      WHERE vehicle_id = $1
      ORDER BY install_date DESC NULLS LAST, id DESC;`,
      [vehicleId]
    );
    return res.rows;
  },

  async getDetails(pool, userId, modificationId) {
    const modRes = await pool.query(
      `SELECT 
        m.id, m.vehicle_id, m.name, m.category, m.brand, m.model,
        to_char(m.install_date, 'YYYY-MM-DD') AS install_date,
        m.install_mileage, m.cost, m.status, m.notes, m.created_at, m.updated_at
      FROM "Modifications" m
      JOIN "Vehicles" v ON m.vehicle_id = v.id
      WHERE m.id = $1 AND v.user_id = $2;`,
      [modificationId, userId]
    );
    if (modRes.rowCount === 0) {
      throw new NotFoundError('改裝品不存在');
    }

    const photosRes = await pool.query(
      `SELECT id, modification_id, url, created_at FROM "ModificationPhotos" WHERE modification_id = $1 ORDER BY id ASC;`,
      [modificationId]
    );
    const setsRes = await pool.query(
      `SELECT id, modification_id, name, is_current, settings, notes, created_at, updated_at FROM "ModificationSettingSets" WHERE modification_id = $1 ORDER BY is_current DESC, id ASC;`,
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
          vehicle_id, name, category, brand, model, install_date, install_mileage, cost, status, notes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING id, vehicle_id, name, category, brand, model, to_char(install_date, 'YYYY-MM-DD') AS install_date, install_mileage, cost, status, notes, created_at, updated_at;`,
        [
          vehicleId,
          req.name,
          req.category ?? null,
          req.brand ?? null,
          req.model ?? null,
          req.install_date ?? null,
          req.install_mileage ?? null,
          req.cost ?? 0,
          req.status ?? 'installed',
          req.notes ?? null,
        ]
      );
      const mod = res.rows[0];

      if (Array.isArray(req.photo_urls) && req.photo_urls.length > 0) {
        for (const url of req.photo_urls) {
          await client.query(
            `INSERT INTO "ModificationPhotos" (modification_id, url) VALUES ($1, $2);`,
            [mod.id, url]
          );
        }
      }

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
      for (const key of ['name', 'category', 'brand', 'model', 'install_date', 'install_mileage', 'cost', 'status', 'notes']) {
        if (req[key] !== undefined) {
          fields.push(`${key} = $${idx++}`);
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
        `SELECT id, vehicle_id, name, category, brand, model, to_char(install_date, 'YYYY-MM-DD') AS install_date, install_mileage, cost, status, notes, created_at, updated_at FROM "Modifications" WHERE id = $1;`,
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

  async addPhotos(pool, userId, modificationId, urls) {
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

      const photos = [];
      for (const url of urls) {
        const pRes = await client.query(
          `INSERT INTO "ModificationPhotos" (modification_id, url) VALUES ($1, $2) RETURNING id, modification_id, url, created_at;`,
          [modificationId, url]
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
      `DELETE FROM "ModificationPhotos" mp USING "Modifications" m, "Vehicles" v WHERE mp.id = $1 AND mp.modification_id = m.id AND m.vehicle_id = v.id AND v.user_id = $2;`,
      [photoId, userId]
    );
    if (res.rowCount === 0) {
      throw new NotFoundError('相片不存在');
    }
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
        `INSERT INTO "ModificationSettingSets" (modification_id, name, is_current, settings, notes)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, modification_id, name, is_current, settings, notes, created_at, updated_at;`,
        [modificationId, req.name, req.is_current ?? false, JSON.stringify(req.settings ?? {}), req.notes ?? null]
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
         RETURNING id, modification_id, name, is_current, settings, notes, created_at, updated_at;`,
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
    const ownerRes = await pool.query(
      `SELECT 1 FROM "Modifications" m JOIN "Vehicles" v ON m.vehicle_id = v.id WHERE m.id = $1 AND v.user_id = $2;`,
      [modificationId, userId]
    );
    if (ownerRes.rowCount === 0) {
      throw new NotFoundError('改裝品不存在');
    }

    const fields = [];
    const values = [];
    let idx = 1;
    if (req.name !== undefined) {
      fields.push(`name = $${idx++}`);
      values.push(req.name);
    }
    if (req.settings !== undefined) {
      fields.push(`settings = $${idx++}`);
      values.push(JSON.stringify(req.settings));
    }
    if (req.notes !== undefined) {
      fields.push(`notes = $${idx++}`);
      values.push(req.notes);
    }
    if (fields.length === 0) {
      const res = await pool.query(
        `SELECT id, modification_id, name, is_current, settings, notes, created_at, updated_at FROM "ModificationSettingSets" WHERE id = $1 AND modification_id = $2;`,
        [setId, modificationId]
      );
      if (res.rowCount === 0) throw new NotFoundError('設定組不存在');
      return res.rows[0];
    }

    fields.push(`updated_at = now()`);
    values.push(setId, modificationId);
    const res = await pool.query(
      `UPDATE "ModificationSettingSets" SET ${fields.join(', ')} WHERE id = $${idx++} AND modification_id = $${idx}
       RETURNING id, modification_id, name, is_current, settings, notes, created_at, updated_at;`,
      values
    );
    if (res.rowCount === 0) {
      throw new NotFoundError('設定組不存在');
    }
    return res.rows[0];
  },

  async deleteSettingSet(pool, userId, modificationId, setId) {
    const res = await pool.query(
      `DELETE FROM "ModificationSettingSets" s USING "Modifications" m, "Vehicles" v
       WHERE s.id = $1 AND s.modification_id = $2 AND m.id = s.modification_id AND m.vehicle_id = v.id AND v.user_id = $3;`,
      [setId, modificationId, userId]
    );
    if (res.rowCount === 0) {
      throw new NotFoundError('設定組不存在');
    }
  },

  async cloneSettingSet(pool, userId, modificationId, setId, newName) {
    const origRes = await pool.query(
      `SELECT s.name, s.settings, s.notes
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
    const clonedName = newName || `${orig.name} (複製)`;

    const res = await pool.query(
      `INSERT INTO "ModificationSettingSets" (modification_id, name, is_current, settings, notes)
       VALUES ($1, $2, false, $3, $4)
       RETURNING id, modification_id, name, is_current, settings, notes, created_at, updated_at;`,
      [modificationId, clonedName, JSON.stringify(orig.settings ?? {}), orig.notes]
    );
    return res.rows[0];
  },
};
