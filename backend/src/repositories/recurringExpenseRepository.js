import { NotFoundError } from './errors.js';

export const recurringExpenseRepository = {
  async list(pool, userId, vehicleId) {
    const vRes = await pool.query(
      `SELECT 1 FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }

    const res = await pool.query(
      `SELECT 
        id, vehicle_id, category, title, amount,
        to_char(paid_date, 'YYYY-MM-DD') AS paid_date,
        to_char(coverage_start_date, 'YYYY-MM-DD') AS coverage_start_date,
        to_char(coverage_end_date, 'YYYY-MM-DD') AS coverage_end_date,
        notes, created_at, updated_at
      FROM "RecurringExpenses"
      WHERE vehicle_id = $1
      ORDER BY paid_date DESC, id DESC;`,
      [vehicleId]
    );
    return res.rows;
  },

  async getByID(pool, userId, id) {
    const res = await pool.query(
      `SELECT 
        re.id, re.vehicle_id, re.category, re.title, re.amount,
        to_char(re.paid_date, 'YYYY-MM-DD') AS paid_date,
        to_char(re.coverage_start_date, 'YYYY-MM-DD') AS coverage_start_date,
        to_char(re.coverage_end_date, 'YYYY-MM-DD') AS coverage_end_date,
        re.notes, re.created_at, re.updated_at
      FROM "RecurringExpenses" re
      JOIN "Vehicles" v ON re.vehicle_id = v.id
      WHERE re.id = $1 AND v.user_id = $2;`,
      [id, userId]
    );
    if (res.rowCount === 0) {
      throw new NotFoundError('規費紀錄不存在');
    }
    return res.rows[0];
  },

  async create(pool, userId, vehicleId, req) {
    const vRes = await pool.query(
      `SELECT 1 FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }

    const res = await pool.query(
      `INSERT INTO "RecurringExpenses" (
        vehicle_id, category, title, amount, paid_date, coverage_start_date, coverage_end_date, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING 
        id, vehicle_id, category, title, amount,
        to_char(paid_date, 'YYYY-MM-DD') AS paid_date,
        to_char(coverage_start_date, 'YYYY-MM-DD') AS coverage_start_date,
        to_char(coverage_end_date, 'YYYY-MM-DD') AS coverage_end_date,
        notes, created_at, updated_at;`,
      [
        vehicleId,
        req.category,
        req.title,
        req.amount,
        req.paid_date,
        req.coverage_start_date,
        req.coverage_end_date,
        req.notes ?? null,
      ]
    );
    return res.rows[0];
  },

  async update(pool, userId, id, req) {
    const fields = [];
    const values = [];
    let idx = 1;
    for (const key of ['category', 'title', 'amount', 'paid_date', 'coverage_start_date', 'coverage_end_date', 'notes']) {
      if (req[key] !== undefined) {
        fields.push(`${key} = $${idx++}`);
        values.push(req[key]);
      }
    }
    if (fields.length === 0) {
      return this.getByID(pool, userId, id);
    }

    fields.push(`updated_at = now()`);
    values.push(id, userId);

    const res = await pool.query(
      `UPDATE "RecurringExpenses" re SET ${fields.join(', ')}
       FROM "Vehicles" v
       WHERE re.id = $${idx++} AND re.vehicle_id = v.id AND v.user_id = $${idx}
       RETURNING 
         re.id, re.vehicle_id, re.category, re.title, re.amount,
         to_char(re.paid_date, 'YYYY-MM-DD') AS paid_date,
         to_char(re.coverage_start_date, 'YYYY-MM-DD') AS coverage_start_date,
         to_char(re.coverage_end_date, 'YYYY-MM-DD') AS coverage_end_date,
         re.notes, re.created_at, re.updated_at;`,
      values
    );
    if (res.rowCount === 0) {
      throw new NotFoundError('規費紀錄不存在');
    }
    return res.rows[0];
  },

  async delete(pool, userId, id) {
    const res = await pool.query(
      `DELETE FROM "RecurringExpenses" re USING "Vehicles" v WHERE re.id = $1 AND re.vehicle_id = v.id AND v.user_id = $2;`,
      [id, userId]
    );
    if (res.rowCount === 0) {
      throw new NotFoundError('規費紀錄不存在');
    }
  },

  async getLatestStatus(pool, userId, vehicleId) {
    const vRes = await pool.query(
      `SELECT 1 FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }

    const res = await pool.query(
      `SELECT DISTINCT ON (category)
        id, vehicle_id, category, title, amount,
        to_char(paid_date, 'YYYY-MM-DD') AS paid_date,
        to_char(coverage_start_date, 'YYYY-MM-DD') AS coverage_start_date,
        to_char(coverage_end_date, 'YYYY-MM-DD') AS coverage_end_date,
        notes, created_at, updated_at
      FROM "RecurringExpenses"
      WHERE vehicle_id = $1
      ORDER BY category, coverage_end_date DESC, id DESC;`,
      [vehicleId]
    );
    return res.rows;
  },
};
