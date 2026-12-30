import { NotFoundError } from './errors.js';
import { getTaiwanToday } from '../handlers/handleError.js';

export const reminderRepository = {
  async listReminders(pool, userId, vehicleId) {
    const vRes = await pool.query(
      `SELECT id FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('查無此車輛或無存取權限');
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
      ORDER BY created_at ASC;`,
      [vehicleId]
    );
    return res.rows;
  },

  async createReminder(pool, userId, vehicleId, req) {
    const vRes = await pool.query(
      `SELECT id FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('查無此車輛或無存取權限');
    }

    const res = await pool.query(
      `INSERT INTO "Reminders" (
        vehicle_id, item_name, interval_km, interval_months,
        base_mileage, base_date, last_completed_mileage, last_completed_date,
        last_maintenance_record_id, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::reminder_status)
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
        fields.push(key === 'status' ? `${key} = $${idx++}::reminder_status` : `${key} = $${idx++}`);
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
      if (res.rowCount === 0) throw new NotFoundError('查無此提醒或無存取權限');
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
      throw new NotFoundError('查無此提醒或無存取權限');
    }
    return res.rows[0];
  },

  /**
   * 完成保養提醒 (對齊 4fd5cee Go: 只更新 last_completed_* 與 last_maintenance_record_id，不覆寫 base_*)
   */
  async completeReminder(pool, userId, reminderId, req) {
    const existing = await pool.query(
      `SELECT r.id FROM "Reminders" r JOIN "Vehicles" v ON r.vehicle_id = v.id WHERE r.id = $1 AND v.user_id = $2;`,
      [reminderId, userId]
    );
    if (existing.rowCount === 0) {
      throw new NotFoundError('查無此提醒或無存取權限');
    }
    const doneDate = req.completed_date || req.done_date || getTaiwanToday();
    const doneMileage = req.completed_mileage ?? req.done_mileage ?? null;
    const recordId = req.maintenance_record_id ?? null;

    const res = await pool.query(
      `UPDATE "Reminders"
       SET 
         last_completed_mileage = $2,
         last_completed_date = $3::date,
         last_maintenance_record_id = $4,
         updated_at = now()
       WHERE id = $1
       RETURNING 
         id, vehicle_id, item_name, interval_km, interval_months,
         base_mileage, to_char(base_date, 'YYYY-MM-DD') AS base_date,
         last_completed_mileage, to_char(last_completed_date, 'YYYY-MM-DD') AS last_completed_date,
         last_maintenance_record_id, status, created_at, updated_at;`,
      [reminderId, doneMileage, doneDate, recordId]
    );
    return res.rows[0];
  },

  async deleteReminder(pool, userId, reminderId) {
    const res = await pool.query(
      `DELETE FROM "Reminders" r USING "Vehicles" v WHERE r.id = $1 AND r.vehicle_id = v.id AND v.user_id = $2;`,
      [reminderId, userId]
    );
    if (res.rowCount === 0) {
      throw new NotFoundError('查無此提醒或無存取權限');
    }
  },

  /**
   * 當保養工單修改里程或日期時，同步更新關聯之提醒基準
   * 對齊 4fd5cee Go SyncBaseFromMaintenance 與前端 reminderService.ts
   */
  async syncBaseFromMaintenance(pool, userId, recordId, mileage = null, date = null) {
    const verifyRes = await pool.query(
      `SELECT m.vehicle_id
       FROM "MaintenanceRecords" m
       JOIN "Vehicles" v ON v.id = m.vehicle_id
       WHERE m.id = $1 AND v.user_id = $2;`,
      [recordId, userId]
    );
    if (verifyRes.rowCount === 0) {
      throw new NotFoundError('查無此保養工單或無存取權限');
    }

    const hasDate = date !== null && date !== undefined && date !== '';
    const res = await pool.query(
      `UPDATE "Reminders"
       SET 
         base_mileage = COALESCE($2, base_mileage),
         base_date = CASE WHEN $3::boolean THEN $4::date ELSE base_date END,
         updated_at = now()
       WHERE last_maintenance_record_id = $1;`,
      [recordId, mileage ?? null, hasDate, hasDate ? date : null]
    );
    return { status: 'ok' };
  },
};
