import { NotFoundError, syncVehicleMileage } from './errors.js';

export const vehicleRepository = {
  async listVehicles(pool, userId) {
    const query = `
      SELECT 
        v.id, v.user_id, v.brand, v.model, v.year, 
        to_char(v.manufacture_date, 'YYYY-MM-DD') AS manufacture_date,
        to_char(v.registration_date, 'YYYY-MM-DD') AS registration_date,
        to_char(v.purchase_date, 'YYYY-MM-DD') AS purchase_date,
        v.initial_mileage, v.current_mileage,
        v.vehicle_type, v.purchase_price, v.fuel_type, v.engine_displacement_cc, v.license_plate,
        v.created_at, v.updated_at,
        (
          SELECT vp.url FROM "VehiclePhotos" vp 
          WHERE vp.vehicle_id = v.id 
          ORDER BY vp.is_cover DESC, vp.sort_order ASC, vp.id ASC 
          LIMIT 1
        ) AS cover_url
      FROM "Vehicles" v
      WHERE v.user_id = $1
      ORDER BY v.created_at DESC;
    `;
    const res = await pool.query(query, [userId]);
    return res.rows;
  },

  async getVehicleByID(pool, userId, vehicleId) {
    const vehicleQuery = `
      SELECT 
        id, user_id, brand, model, year, 
        to_char(manufacture_date, 'YYYY-MM-DD') AS manufacture_date,
        to_char(registration_date, 'YYYY-MM-DD') AS registration_date,
        to_char(purchase_date, 'YYYY-MM-DD') AS purchase_date,
        initial_mileage, current_mileage,
        vehicle_type, purchase_price, fuel_type, engine_displacement_cc, license_plate,
        created_at, updated_at
      FROM "Vehicles"
      WHERE id = $1 AND user_id = $2;
    `;
    const vRes = await pool.query(vehicleQuery, [vehicleId, userId]);
    if (vRes.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }

    const photosQuery = `
      SELECT id, vehicle_id, url, sort_order, is_cover, created_at
      FROM "VehiclePhotos"
      WHERE vehicle_id = $1
      ORDER BY sort_order ASC, id ASC;
    `;
    const pRes = await pool.query(photosQuery, [vehicleId]);
    return {
      ...vRes.rows[0],
      photos: pRes.rows,
    };
  },

  async createVehicle(pool, userId, req) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const insertQuery = `
        INSERT INTO "Vehicles" (
          user_id, brand, model, year, manufacture_date, registration_date, purchase_date,
          initial_mileage, current_mileage, vehicle_type, purchase_price, fuel_type,
          engine_displacement_cc, license_plate
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        RETURNING 
          id, user_id, brand, model, year,
          to_char(manufacture_date, 'YYYY-MM-DD') AS manufacture_date,
          to_char(registration_date, 'YYYY-MM-DD') AS registration_date,
          to_char(purchase_date, 'YYYY-MM-DD') AS purchase_date,
          initial_mileage, current_mileage, vehicle_type, purchase_price, fuel_type,
          engine_displacement_cc, license_plate, created_at, updated_at;
      `;
      const initialMileage = req.initial_mileage ?? 0;
      const currentMileage = req.current_mileage ?? initialMileage;
      const res = await client.query(insertQuery, [
        userId,
        req.brand,
        req.model,
        req.year ?? null,
        req.manufacture_date ?? null,
        req.registration_date ?? null,
        req.purchase_date ?? null,
        initialMileage,
        currentMileage,
        req.vehicle_type ?? 'car',
        req.purchase_price ?? null,
        req.fuel_type ?? null,
        req.engine_displacement_cc ?? null,
        req.license_plate ?? null,
      ]);
      const vehicle = res.rows[0];

      if (Array.isArray(req.photo_urls) && req.photo_urls.length > 0) {
        for (let i = 0; i < req.photo_urls.length; i++) {
          await client.query(
            `INSERT INTO "VehiclePhotos" (vehicle_id, url, sort_order, is_cover) VALUES ($1, $2, $3, $4);`,
            [vehicle.id, req.photo_urls[i], i, i === 0]
          );
        }
      }

      await client.query('COMMIT');
      return vehicle;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async updateVehicle(pool, userId, vehicleId, req) {
    const fields = [];
    const values = [];
    let idx = 1;

    // 對齊 Go 規範：明確禁止更新 initial_mileage
    const updatable = [
      'brand', 'model', 'year', 'manufacture_date', 'registration_date', 'purchase_date',
      'current_mileage', 'vehicle_type', 'purchase_price', 'fuel_type',
      'engine_displacement_cc', 'license_plate',
    ];

    for (const key of updatable) {
      if (req[key] !== undefined) {
        fields.push(`${key} = $${idx++}`);
        values.push(req[key]);
      }
    }

    if (fields.length === 0) {
      return this.getVehicleByID(pool, userId, vehicleId);
    }

    fields.push(`updated_at = now()`);
    values.push(vehicleId, userId);

    const query = `
      UPDATE "Vehicles"
      SET ${fields.join(', ')}
      WHERE id = $${idx++} AND user_id = $${idx}
      RETURNING 
        id, user_id, brand, model, year,
        to_char(manufacture_date, 'YYYY-MM-DD') AS manufacture_date,
        to_char(registration_date, 'YYYY-MM-DD') AS registration_date,
        to_char(purchase_date, 'YYYY-MM-DD') AS purchase_date,
        initial_mileage, current_mileage, vehicle_type, purchase_price, fuel_type,
        engine_displacement_cc, license_plate, created_at, updated_at;
    `;
    const res = await pool.query(query, values);
    if (res.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }
    return res.rows[0];
  },

  async deleteVehicle(pool, userId, vehicleId) {
    const res = await pool.query(
      `DELETE FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (res.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }
  },

  async listPhotos(pool, userId, vehicleId) {
    const vRes = await pool.query(
      `SELECT 1 FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }
    const res = await pool.query(
      `SELECT id, vehicle_id, url, sort_order, is_cover, created_at FROM "VehiclePhotos" WHERE vehicle_id = $1 ORDER BY sort_order ASC, id ASC;`,
      [vehicleId]
    );
    return res.rows;
  },

  async addPhoto(pool, userId, vehicleId, url, isCover = false, sortOrder = null) {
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

      // 若目前尚無任何封面照片，自動設為封面
      const coverRes = await client.query(
        `SELECT 1 FROM "VehiclePhotos" WHERE vehicle_id = $1 AND is_cover = true LIMIT 1;`,
        [vehicleId]
      );
      const effectiveIsCover = isCover || coverRes.rowCount === 0;

      if (effectiveIsCover && coverRes.rowCount > 0) {
        await client.query(`UPDATE "VehiclePhotos" SET is_cover = false WHERE vehicle_id = $1;`, [vehicleId]);
      }

      let finalOrder = sortOrder;
      if (finalOrder === null || finalOrder === undefined) {
        const sortRes = await client.query(
          `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM "VehiclePhotos" WHERE vehicle_id = $1;`,
          [vehicleId]
        );
        finalOrder = sortRes.rows[0].next_order;
      }

      const res = await client.query(
        `INSERT INTO "VehiclePhotos" (vehicle_id, url, sort_order, is_cover) VALUES ($1, $2, $3, $4) RETURNING id, vehicle_id, url, sort_order, is_cover, created_at;`,
        [vehicleId, url, finalOrder, effectiveIsCover]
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

  async setCoverPhoto(pool, userId, vehicleId, photoId) {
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
      await client.query(`UPDATE "VehiclePhotos" SET is_cover = false WHERE vehicle_id = $1;`, [vehicleId]);
      const res = await client.query(
        `UPDATE "VehiclePhotos" SET is_cover = true WHERE id = $1 AND vehicle_id = $2 RETURNING id, vehicle_id, url, sort_order, is_cover, created_at;`,
        [photoId, vehicleId]
      );
      if (res.rowCount === 0) {
        throw new NotFoundError('照片不存在');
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

  async deletePhoto(pool, userId, vehicleId, photoId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const delRes = await client.query(
        `DELETE FROM "VehiclePhotos" vp
         USING "Vehicles" v
         WHERE vp.id = $1 AND vp.vehicle_id = $2 AND v.id = vp.vehicle_id AND v.user_id = $3
         RETURNING vp.is_cover;`,
        [photoId, vehicleId, userId]
      );
      if (delRes.rowCount === 0) {
        throw new NotFoundError('照片不存在');
      }

      // 若刪除的是封面照片，自動推選下一張為封面
      if (delRes.rows[0].is_cover) {
        await client.query(
          `UPDATE "VehiclePhotos"
           SET is_cover = true
           WHERE id = (
             SELECT id FROM "VehiclePhotos"
             WHERE vehicle_id = $1
             ORDER BY sort_order ASC, id ASC
             LIMIT 1
           );`,
          [vehicleId]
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

  async syncMileage(pool, userId, vehicleId) {
    await syncVehicleMileage(pool, vehicleId, userId);
    return { success: true };
  },
};
