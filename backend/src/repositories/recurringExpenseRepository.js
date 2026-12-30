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
        to_char(expense_date, 'YYYY-MM-DD') AS expense_date,
        to_char(next_due_date, 'YYYY-MM-DD') AS next_due_date,
        notes, created_at, updated_at
      FROM "RecurringExpenses"
      WHERE vehicle_id = $1
      ORDER BY expense_date DESC, id DESC;`,
      [vehicleId]
    );
    return res.rows;
  },

  async getByID(pool, userId, id) {
    const res = await pool.query(
      `SELECT 
        re.id, re.vehicle_id, re.category, re.title, re.amount,
        to_char(re.expense_date, 'YYYY-MM-DD') AS expense_date,
        to_char(re.next_due_date, 'YYYY-MM-DD') AS next_due_date,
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
        vehicle_id, category, title, amount, expense_date, next_due_date, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING 
        id, vehicle_id, category, title, amount,
        to_char(expense_date, 'YYYY-MM-DD') AS expense_date,
        to_char(next_due_date, 'YYYY-MM-DD') AS next_due_date,
        notes, created_at, updated_at;`,
      [vehicleId, req.category, req.title, req.amount, req.expense_date, req.next_due_date ?? null, req.notes ?? null]
    );
    return res.rows[0];
  },

  async update(pool, userId, id, req) {
    const fields = [];
    const values = [];
    let idx = 1;
    for (const key of ['category', 'title', 'amount', 'expense_date', 'next_due_date', 'notes']) {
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
         to_char(re.expense_date, 'YYYY-MM-DD') AS expense_date,
         to_char(re.next_due_date, 'YYYY-MM-DD') AS next_due_date,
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
        to_char(expense_date, 'YYYY-MM-DD') AS expense_date,
        to_char(next_due_date, 'YYYY-MM-DD') AS next_due_date,
        notes, created_at, updated_at
      FROM "RecurringExpenses"
      WHERE vehicle_id = $1
      ORDER BY category, expense_date DESC, id DESC;`,
      [vehicleId]
    );
    return res.rows;
  },
};
