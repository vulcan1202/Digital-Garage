import { NotFoundError } from './errors.js';

export const reminderRepository = {
  async listReminders(pool, userId, vehicleId) {
    const vRes = await pool.query(
      `SELECT 1 FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }

    const res = await pool.query(
      `SELECT 
        id, vehicle_id, item_name, interval_km, interval_months,
        base_mileage,
        to_char(base_date, 'YYYY-MM-DD') AS base_date,
        last_completed_mileage,
        to_char(last_completed_date, 'YYYY-MM-DD') AS last_completed_date,
        last_maintenance_record_id,
        status, created_at, updated_at
      FROM "Reminders"
      WHERE vehicle_id = $1
      ORDER BY status ASC, base_date ASC NULLS LAST, base_mileage ASC NULLS LAST, id DESC;`,
      [vehicleId]
    );
    return res.rows;
  },

  async createReminder(pool, userId, vehicleId, req) {
    const vRes = await pool.query(
      `SELECT 1 FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }

    const res = await pool.query(
      `INSERT INTO "Reminders" (
        vehicle_id, item_name, interval_km, interval_months,
        base_mileage, base_date, last_completed_mileage, last_completed_date,
        last_maintenance_record_id, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING 
        id, vehicle_id, item_name, interval_km, interval_months,
        base_mileage,
        to_char(base_date, 'YYYY-MM-DD') AS base_date,
        last_completed_mileage,
        to_char(last_completed_date, 'YYYY-MM-DD') AS last_completed_date,
        last_maintenance_record_id,
        status, created_at, updated_at;`,
      [
        vehicleId,
        req.item_name,
        req.interval_km ?? null,
        req.interval_months ?? null,
        req.base_mileage ?? null,
        req.base_date ?? null,
        req.last_completed_mileage ?? null,
        req.last_completed_date ?? null,
        req.last_maintenance_record_id ?? null,
        req.status ?? 'active',
      ]
    );
    return res.rows[0];
  },

  async updateReminder(pool, userId, reminderId, req) {
    const fields = [];
    const values = [];
    let idx = 1;
    const updatable = [
      'item_name', 'interval_km', 'interval_months',
      'base_mileage', 'base_date', 'last_completed_mileage', 'last_completed_date',
      'last_maintenance_record_id', 'status',
    ];
    for (const key of updatable) {
      if (req[key] !== undefined) {
        fields.push(`${key} = $${idx++}`);
        values.push(req[key]);
      }
    }
    if (fields.length === 0) {
      const res = await pool.query(
        `SELECT r.id, r.vehicle_id, r.item_name, r.interval_km, r.interval_months,
          r.base_mileage, to_char(r.base_date, 'YYYY-MM-DD') AS base_date,
          r.last_completed_mileage, to_char(r.last_completed_date, 'YYYY-MM-DD') AS last_completed_date,
          r.last_maintenance_record_id, r.status, r.created_at, r.updated_at
         FROM "Reminders" r JOIN "Vehicles" v ON r.vehicle_id = v.id
         WHERE r.id = $1 AND v.user_id = $2;`,
        [reminderId, userId]
      );
      if (res.rowCount === 0) throw new NotFoundError('保養提醒不存在');
      return res.rows[0];
    }

    fields.push(`updated_at = now()`);
    values.push(reminderId, userId);
    const res = await pool.query(
      `UPDATE "Reminders" r SET ${fields.join(', ')}
       FROM "Vehicles" v
       WHERE r.id = $${idx++} AND r.vehicle_id = v.id AND v.user_id = $${idx}
       RETURNING 
         r.id, r.vehicle_id, r.item_name, r.interval_km, r.interval_months,
         r.base_mileage, to_char(r.base_date, 'YYYY-MM-DD') AS base_date,
         r.last_completed_mileage, to_char(r.last_completed_date, 'YYYY-MM-DD') AS last_completed_date,
         r.last_maintenance_record_id, r.status, r.created_at, r.updated_at;`,
      values
    );
    if (res.rowCount === 0) {
      throw new NotFoundError('保養提醒不存在');
    }
    return res.rows[0];
  },

  async completeReminder(pool, userId, reminderId, req) {
    const existing = await pool.query(
      `SELECT r.id FROM "Reminders" r JOIN "Vehicles" v ON r.vehicle_id = v.id WHERE r.id = $1 AND v.user_id = $2;`,
      [reminderId, userId]
    );
    if (existing.rowCount === 0) {
      throw new NotFoundError('保養提醒不存在');
    }
    const doneDate = req.completed_date || req.done_date || new Date().toISOString().slice(0, 10);
    const doneMileage = req.completed_mileage ?? req.done_mileage ?? null;
    const recordId = req.maintenance_record_id ?? null;

    const res = await pool.query(
      `UPDATE "Reminders"
       SET 
         base_date = $1,
         base_mileage = COALESCE($2, base_mileage),
         last_completed_date = $1,
         last_completed_mileage = COALESCE($2, last_completed_mileage),
         last_maintenance_record_id = COALESCE($3, last_maintenance_record_id),
         updated_at = now()
       WHERE id = $4
       RETURNING 
         id, vehicle_id, item_name, interval_km, interval_months,
         base_mileage, to_char(base_date, 'YYYY-MM-DD') AS base_date,
         last_completed_mileage, to_char(last_completed_date, 'YYYY-MM-DD') AS last_completed_date,
         last_maintenance_record_id, status, created_at, updated_at;`,
      [doneDate, doneMileage, recordId, reminderId]
    );
    return res.rows[0];
  },

  async deleteReminder(pool, userId, reminderId) {
    const res = await pool.query(
      `DELETE FROM "Reminders" r USING "Vehicles" v WHERE r.id = $1 AND r.vehicle_id = v.id AND v.user_id = $2;`,
      [reminderId, userId]
    );
    if (res.rowCount === 0) {
      throw new NotFoundError('保養提醒不存在');
    }
  },

  async syncBase(pool, userId, req) {
    const { vehicle_id, completed_date, completed_mileage, done_date, done_mileage, maintenance_record_id, reminder_ids } = req;
    const vRes = await pool.query(
      `SELECT 1 FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicle_id, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }

    const updated = [];
    for (const id of reminder_ids) {
      const r = await this.completeReminder(pool, userId, id, {
        completed_date: completed_date || done_date,
        completed_mileage: completed_mileage ?? done_mileage,
        maintenance_record_id,
      });
      updated.push(r);
    }
    return updated;
  },
};
