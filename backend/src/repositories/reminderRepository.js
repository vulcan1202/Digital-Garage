import { NotFoundError } from './errors.js';

function addMonths(dateStr, months) {
  if (!dateStr || !months) return null;
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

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
        id, vehicle_id, title, category, interval_km, interval_months,
        to_char(last_done_date, 'YYYY-MM-DD') AS last_done_date, last_done_mileage,
        to_char(next_due_date, 'YYYY-MM-DD') AS next_due_date, next_due_mileage,
        is_active, notes, created_at, updated_at
      FROM "Reminders"
      WHERE vehicle_id = $1
      ORDER BY is_active DESC, next_due_date ASC NULLS LAST, next_due_mileage ASC NULLS LAST, id DESC;`,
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

    const nextDueDate = req.next_due_date ?? (req.last_done_date && req.interval_months ? addMonths(req.last_done_date, req.interval_months) : null);
    const nextDueMileage = req.next_due_mileage ?? (req.last_done_mileage != null && req.interval_km != null ? req.last_done_mileage + req.interval_km : null);

    const res = await pool.query(
      `INSERT INTO "Reminders" (
        vehicle_id, title, category, interval_km, interval_months,
        last_done_date, last_done_mileage, next_due_date, next_due_mileage, is_active, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING 
        id, vehicle_id, title, category, interval_km, interval_months,
        to_char(last_done_date, 'YYYY-MM-DD') AS last_done_date, last_done_mileage,
        to_char(next_due_date, 'YYYY-MM-DD') AS next_due_date, next_due_mileage,
        is_active, notes, created_at, updated_at;`,
      [
        vehicleId,
        req.title,
        req.category ?? 'maintenance',
        req.interval_km ?? null,
        req.interval_months ?? null,
        req.last_done_date ?? null,
        req.last_done_mileage ?? null,
        nextDueDate,
        nextDueMileage,
        req.is_active ?? true,
        req.notes ?? null,
      ]
    );
    return res.rows[0];
  },

  async updateReminder(pool, userId, reminderId, req) {
    const fields = [];
    const values = [];
    let idx = 1;
    const updatable = [
      'title', 'category', 'interval_km', 'interval_months',
      'last_done_date', 'last_done_mileage', 'next_due_date', 'next_due_mileage',
      'is_active', 'notes',
    ];
    for (const key of updatable) {
      if (req[key] !== undefined) {
        fields.push(`${key} = $${idx++}`);
        values.push(req[key]);
      }
    }
    if (fields.length === 0) {
      const res = await pool.query(
        `SELECT r.id, r.vehicle_id, r.title, r.category, r.interval_km, r.interval_months,
          to_char(r.last_done_date, 'YYYY-MM-DD') AS last_done_date, r.last_done_mileage,
          to_char(r.next_due_date, 'YYYY-MM-DD') AS next_due_date, r.next_due_mileage,
          r.is_active, r.notes, r.created_at, r.updated_at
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
         r.id, r.vehicle_id, r.title, r.category, r.interval_km, r.interval_months,
         to_char(r.last_done_date, 'YYYY-MM-DD') AS last_done_date, r.last_done_mileage,
         to_char(r.next_due_date, 'YYYY-MM-DD') AS next_due_date, r.next_due_mileage,
         r.is_active, r.notes, r.created_at, r.updated_at;`,
      values
    );
    if (res.rowCount === 0) {
      throw new NotFoundError('保養提醒不存在');
    }
    return res.rows[0];
  },

  async completeReminder(pool, userId, reminderId, req) {
    const existing = await pool.query(
      `SELECT r.id, r.interval_km, r.interval_months
       FROM "Reminders" r JOIN "Vehicles" v ON r.vehicle_id = v.id
       WHERE r.id = $1 AND v.user_id = $2;`,
      [reminderId, userId]
    );
    if (existing.rowCount === 0) {
      throw new NotFoundError('保養提醒不存在');
    }
    const { interval_km, interval_months } = existing.rows[0];
    const doneDate = req.done_date || new Date().toISOString().slice(0, 10);
    const doneMileage = req.done_mileage ?? null;
    const nextDueDate = interval_months ? addMonths(doneDate, interval_months) : null;
    const nextDueMileage = doneMileage != null && interval_km != null ? doneMileage + interval_km : null;

    const res = await pool.query(
      `UPDATE "Reminders"
       SET last_done_date = $1, last_done_mileage = $2, next_due_date = $3, next_due_mileage = $4, updated_at = now()
       WHERE id = $5
       RETURNING 
         id, vehicle_id, title, category, interval_km, interval_months,
         to_char(last_done_date, 'YYYY-MM-DD') AS last_done_date, last_done_mileage,
         to_char(next_due_date, 'YYYY-MM-DD') AS next_due_date, next_due_mileage,
         is_active, notes, created_at, updated_at;`,
      [doneDate, doneMileage, nextDueDate, nextDueMileage, reminderId]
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
    const { vehicle_id, done_date, done_mileage, reminder_ids } = req;
    const vRes = await pool.query(
      `SELECT 1 FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicle_id, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }

    const updated = [];
    for (const id of reminder_ids) {
      const r = await this.completeReminder(pool, userId, id, { done_date, done_mileage });
      updated.push(r);
    }
    return updated;
  },
};
