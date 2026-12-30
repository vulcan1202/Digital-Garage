import { NotFoundError, syncVehicleMileage } from './errors.js';

export const maintenanceRepository = {
  async listMaintenance(pool, userId, vehicleId) {
    const vRes = await pool.query(
      `SELECT 1 FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }

    const res = await pool.query(
      `SELECT 
        m.id, m.vehicle_id, to_char(m.maintenance_date, 'YYYY-MM-DD') AS maintenance_date,
        m.mileage, m.title, m.description, m.cost, m.shop_name, m.created_at, m.updated_at,
        COALESCE(
          (SELECT json_agg(json_build_object('id', mp.id, 'maintenance_id', mp.maintenance_id, 'url', mp.url, 'created_at', mp.created_at) ORDER BY mp.id ASC)
           FROM "MaintenancePhotos" mp WHERE mp.maintenance_id = m.id),
          '[]'::json
        ) AS photos
      FROM "MaintenanceRecords" m
      WHERE m.vehicle_id = $1
      ORDER BY m.maintenance_date DESC, m.mileage DESC;`,
      [vehicleId]
    );
    return res.rows;
  },

  async createMaintenance(pool, userId, vehicleId, req) {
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
        `INSERT INTO "MaintenanceRecords" (
          vehicle_id, maintenance_date, mileage, title, description, cost, shop_name
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id, vehicle_id, to_char(maintenance_date, 'YYYY-MM-DD') AS maintenance_date, mileage, title, description, cost, shop_name, created_at, updated_at;`,
        [vehicleId, req.maintenance_date, req.mileage, req.title, req.description ?? null, req.cost ?? 0, req.shop_name ?? null]
      );
      const record = res.rows[0];
      const photos = [];

      if (Array.isArray(req.photo_urls) && req.photo_urls.length > 0) {
        for (const url of req.photo_urls) {
          const pRes = await client.query(
            `INSERT INTO "MaintenancePhotos" (maintenance_id, url) VALUES ($1, $2) RETURNING id, maintenance_id, url, created_at;`,
            [record.id, url]
          );
          photos.push(pRes.rows[0]);
        }
      }

      await syncVehicleMileage(client, vehicleId, userId);
      await client.query('COMMIT');
      return { ...record, photos };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async updateMaintenance(pool, userId, maintenanceId, req) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ownerRes = await client.query(
        `SELECT m.vehicle_id FROM "MaintenanceRecords" m JOIN "Vehicles" v ON m.vehicle_id = v.id WHERE m.id = $1 AND v.user_id = $2;`,
        [maintenanceId, userId]
      );
      if (ownerRes.rowCount === 0) {
        throw new NotFoundError('保養紀錄不存在');
      }
      const vehicleId = ownerRes.rows[0].vehicle_id;

      const fields = [];
      const values = [];
      let idx = 1;
      for (const key of ['maintenance_date', 'mileage', 'title', 'description', 'cost', 'shop_name']) {
        if (req[key] !== undefined) {
          fields.push(`${key} = $${idx++}`);
          values.push(req[key]);
        }
      }

      if (fields.length > 0) {
        fields.push(`updated_at = now()`);
        values.push(maintenanceId);
        await client.query(`UPDATE "MaintenanceRecords" SET ${fields.join(', ')} WHERE id = $${idx};`, values);
        await syncVehicleMileage(client, vehicleId, userId);
      }

      const res = await client.query(
        `SELECT id, vehicle_id, to_char(maintenance_date, 'YYYY-MM-DD') AS maintenance_date, mileage, title, description, cost, shop_name, created_at, updated_at FROM "MaintenanceRecords" WHERE id = $1;`,
        [maintenanceId]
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

  async deleteMaintenance(pool, userId, maintenanceId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(
        `DELETE FROM "MaintenanceRecords" m USING "Vehicles" v WHERE m.id = $1 AND m.vehicle_id = v.id AND v.user_id = $2 RETURNING m.vehicle_id;`,
        [maintenanceId, userId]
      );
      if (res.rowCount === 0) {
        throw new NotFoundError('保養紀錄不存在');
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

  async addPhotos(pool, userId, maintenanceId, urls) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ownerRes = await client.query(
        `SELECT 1 FROM "MaintenanceRecords" m JOIN "Vehicles" v ON m.vehicle_id = v.id WHERE m.id = $1 AND v.user_id = $2;`,
        [maintenanceId, userId]
      );
      if (ownerRes.rowCount === 0) {
        throw new NotFoundError('保養紀錄不存在');
      }

      const photos = [];
      for (const url of urls) {
        const pRes = await client.query(
          `INSERT INTO "MaintenancePhotos" (maintenance_id, url) VALUES ($1, $2) RETURNING id, maintenance_id, url, created_at;`,
          [maintenanceId, url]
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
      `DELETE FROM "MaintenancePhotos" mp USING "MaintenanceRecords" m, "Vehicles" v WHERE mp.id = $1 AND mp.maintenance_id = m.id AND m.vehicle_id = v.id AND v.user_id = $2;`,
      [photoId, userId]
    );
    if (res.rowCount === 0) {
      throw new NotFoundError('相片不存在');
    }
  },
};
