import { NotFoundError, syncVehicleMileage } from './errors.js';

export const refuelRepository = {
  async listRefuels(pool, userId, vehicleId) {
    const vRes = await pool.query(
      `SELECT 1 FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }

    const res = await pool.query(
      `SELECT 
        id, vehicle_id, to_char(refuel_date, 'YYYY-MM-DD') AS refuel_date,
        mileage, volume, price_per_unit, total_cost, fuel_type,
        created_at, updated_at
      FROM "Refuels"
      WHERE vehicle_id = $1
      ORDER BY refuel_date DESC, mileage DESC;`,
      [vehicleId]
    );
    return res.rows;
  },

  async createRefuel(pool, userId, vehicleId, req) {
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
        `INSERT INTO "Refuels" (
          vehicle_id, refuel_date, mileage, volume, price_per_unit, total_cost, fuel_type
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id, vehicle_id, to_char(refuel_date, 'YYYY-MM-DD') AS refuel_date, mileage, volume, price_per_unit, total_cost, fuel_type, created_at, updated_at;`,
        [vehicleId, req.refuel_date, req.mileage, req.volume, req.price_per_unit, req.total_cost, req.fuel_type ?? null]
      );

      await syncVehicleMileage(client, vehicleId, userId);
      await client.query('COMMIT');
      return res.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async updateRefuel(pool, userId, refuelId, req) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ownerRes = await client.query(
        `SELECT r.vehicle_id FROM "Refuels" r JOIN "Vehicles" v ON r.vehicle_id = v.id WHERE r.id = $1 AND v.user_id = $2;`,
        [refuelId, userId]
      );
      if (ownerRes.rowCount === 0) {
        throw new NotFoundError('加油紀錄不存在');
      }
      const vehicleId = ownerRes.rows[0].vehicle_id;

      const fields = [];
      const values = [];
      let idx = 1;
      for (const key of ['refuel_date', 'mileage', 'volume', 'price_per_unit', 'total_cost', 'fuel_type']) {
        if (req[key] !== undefined) {
          fields.push(`${key} = $${idx++}`);
          values.push(req[key]);
        }
      }

      if (fields.length > 0) {
        fields.push(`updated_at = now()`);
        values.push(refuelId);
        const res = await client.query(
          `UPDATE "Refuels" SET ${fields.join(', ')} WHERE id = $${idx}
           RETURNING id, vehicle_id, to_char(refuel_date, 'YYYY-MM-DD') AS refuel_date, mileage, volume, price_per_unit, total_cost, fuel_type, created_at, updated_at;`,
          values
        );
        await syncVehicleMileage(client, vehicleId, userId);
        await client.query('COMMIT');
        return res.rows[0];
      }

      const res = await client.query(
        `SELECT id, vehicle_id, to_char(refuel_date, 'YYYY-MM-DD') AS refuel_date, mileage, volume, price_per_unit, total_cost, fuel_type, created_at, updated_at FROM "Refuels" WHERE id = $1;`,
        [refuelId]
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

  async deleteRefuel(pool, userId, refuelId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(
        `DELETE FROM "Refuels" r USING "Vehicles" v WHERE r.id = $1 AND r.vehicle_id = v.id AND v.user_id = $2 RETURNING r.vehicle_id;`,
        [refuelId, userId]
      );
      if (res.rowCount === 0) {
        throw new NotFoundError('加油紀錄不存在');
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
};
