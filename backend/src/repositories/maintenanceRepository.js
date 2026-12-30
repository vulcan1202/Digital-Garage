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
        m.id, m.vehicle_id, m.record_type, m.item_name,
        to_char(m.service_date, 'YYYY-MM-DD') AS service_date,
        m.mileage, m.cost, m.shop_name, m.note, m.created_at, m.updated_at,
        COALESCE(
          (SELECT json_agg(
            json_build_object(
              'id', mp.id,
              'maintenance_record_id', mp.maintenance_record_id,
              'url', mp.url,
              'sort_order', mp.sort_order,
              'created_at', mp.created_at
            ) ORDER BY mp.sort_order ASC, mp.id ASC
          )
           FROM "MaintenancePhotos" mp WHERE mp.maintenance_record_id = m.id),
          '[]'::json
        ) AS photos
      FROM "MaintenanceRecords" m
      WHERE m.vehicle_id = $1
      ORDER BY m.service_date DESC, m.mileage DESC;`,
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
          vehicle_id, record_type, item_name, service_date, mileage, cost, shop_name, note
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, vehicle_id, record_type, item_name, to_char(service_date, 'YYYY-MM-DD') AS service_date, mileage, cost, shop_name, note, created_at, updated_at;`,
        [
          vehicleId,
          req.record_type ?? 'maintenance',
          req.item_name,
          req.service_date,
          req.mileage,
          req.cost ?? 0,
          req.shop_name ?? null,
          req.note ?? null,
        ]
      );
      const record = res.rows[0];
      const photos = [];

      if (Array.isArray(req.photo_urls) && req.photo_urls.length > 0) {
        for (let i = 0; i < req.photo_urls.length; i++) {
          const pRes = await client.query(
            `INSERT INTO "MaintenancePhotos" (maintenance_record_id, url, sort_order) VALUES ($1, $2, $3) RETURNING id, maintenance_record_id, url, sort_order, created_at;`,
            [record.id, req.photo_urls[i], i]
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
      for (const key of ['record_type', 'item_name', 'service_date', 'mileage', 'cost', 'shop_name', 'note']) {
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
        `SELECT id, vehicle_id, record_type, item_name, to_char(service_date, 'YYYY-MM-DD') AS service_date, mileage, cost, shop_name, note, created_at, updated_at FROM "MaintenanceRecords" WHERE id = $1;`,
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

      const sortRes = await client.query(
        `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM "MaintenancePhotos" WHERE maintenance_record_id = $1;`,
        [maintenanceId]
      );
      let nextOrder = sortRes.rows[0].next_order;

      const photos = [];
      for (const url of urls) {
        const pRes = await client.query(
          `INSERT INTO "MaintenancePhotos" (maintenance_record_id, url, sort_order) VALUES ($1, $2, $3) RETURNING id, maintenance_record_id, url, sort_order, created_at;`,
          [maintenanceId, url, nextOrder++]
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
      `DELETE FROM "MaintenancePhotos" mp
       USING "MaintenanceRecords" m, "Vehicles" v
       WHERE mp.id = $1 AND mp.maintenance_record_id = m.id AND m.vehicle_id = v.id AND v.user_id = $2
       RETURNING mp.url;`,
      [photoId, userId]
    );
    if (res.rowCount === 0) {
      throw new NotFoundError('相片不存在');
    }
    return res.rows[0].url;
  },
};
