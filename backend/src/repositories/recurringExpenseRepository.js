import { NotFoundError } from './errors.js';
import { getTaiwanToday } from '../handlers/handleError.js';

export const RECURRING_CATEGORIES = [
  { category: 'license_tax', title: '牌照稅' },
  { category: 'road_maintenance_fee', title: '公路使用養護安全管理費' },
  { category: 'inspection', title: '定期檢驗 / 排氣定檢' },
  { category: 'compulsory_insurance', title: '強制汽車責任險' },
  { category: 'liability_insurance', title: '任意第三人責任險' },
  { category: 'other', title: '其他' },
];

export const VALID_RECURRING_CATEGORY_SET = new Set(RECURRING_CATEGORIES.map((c) => c.category));

function diffDaysUtc(dateStrA, dateStrB) {
  const a = new Date(`${dateStrA}T00:00:00Z`);
  const b = new Date(`${dateStrB}T00:00:00Z`);
  return Math.round((a.getTime() - b.getTime()) / (24 * 60 * 60 * 1000));
}

export const recurringExpenseRepository = {
  async list(pool, userId, vehicleId, category = '') {
    const vRes = await pool.query(
      `SELECT id FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('查無此車輛或無存取權限');
    }

    const res = await pool.query(
      `SELECT 
        id, vehicle_id, category, title, amount,
        to_char(paid_date, 'YYYY-MM-DD') AS paid_date,
        to_char(coverage_start_date, 'YYYY-MM-DD') AS coverage_start_date,
        to_char(coverage_end_date, 'YYYY-MM-DD') AS coverage_end_date,
        notes, created_at, updated_at
      FROM "RecurringExpenses"
      WHERE vehicle_id = $1 AND ($2 = '' OR category::text = $2)
      ORDER BY coverage_end_date DESC, paid_date DESC, id DESC;`,
      [vehicleId, category || '']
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
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1. 鎖定並校驗車輛所有權
      const vRes = await client.query(
        `SELECT id FROM "Vehicles" WHERE id = $1 AND user_id = $2 FOR UPDATE;`,
        [vehicleId, userId]
      );
      if (vRes.rowCount === 0) {
        throw new NotFoundError('查無此車輛或無存取權限');
      }

      // 2. 若指定同步行照原發照日或出廠日，於同一交易更新 Vehicles
      if (req.sync_as_registration_date) {
        await client.query(
          `UPDATE "Vehicles" SET registration_date = $1::date, updated_at = now() WHERE id = $2 AND user_id = $3;`,
          [req.sync_as_registration_date, vehicleId, userId]
        );
      } else if (req.sync_as_manufacture_date) {
        await client.query(
          `UPDATE "Vehicles" SET manufacture_date = $1::date, updated_at = now() WHERE id = $2 AND user_id = $3;`,
          [req.sync_as_manufacture_date, vehicleId, userId]
        );
      }

      const res = await client.query(
        `INSERT INTO "RecurringExpenses" (
          vehicle_id, category, title, amount, paid_date, coverage_start_date, coverage_end_date, notes
        ) VALUES ($1, $2::recurring_expense_category, $3, $4, $5::date, $6::date, $7::date, $8)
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

      await client.query('COMMIT');
      return res.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async update(pool, userId, id, req) {
    const fields = [];
    const values = [];
    let idx = 1;
    for (const key of ['category', 'title', 'amount', 'paid_date', 'coverage_start_date', 'coverage_end_date', 'notes']) {
      if (req[key] !== undefined) {
        if (key === 'category') {
          fields.push(`category = $${idx++}::recurring_expense_category`);
        } else if (key === 'paid_date' || key === 'coverage_start_date' || key === 'coverage_end_date') {
          fields.push(`${key} = $${idx++}::date`);
        } else {
          fields.push(`${key} = $${idx++}`);
        }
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

  /**
   * 取得指定車輛在固定 5 個週期類別之最新涵蓋與到期狀態 (對齊 4fd5cee Go GetLatestStatusSummary)
   */
  async getLatestStatus(pool, userId, vehicleId) {
    const vRes = await pool.query(
      `SELECT id FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('查無此車輛或無存取權限');
    }

    const res = await pool.query(
      `SELECT DISTINCT ON (category)
        id, category, title,
        to_char(paid_date, 'YYYY-MM-DD') AS paid_date,
        to_char(coverage_end_date, 'YYYY-MM-DD') AS coverage_end_date
      FROM "RecurringExpenses"
      WHERE vehicle_id = $1
      ORDER BY category, coverage_end_date DESC, id DESC;`,
      [vehicleId]
    );

    const latestByCat = new Map();
    for (const row of res.rows) {
      latestByCat.set(row.category, row);
    }

    const todayStr = getTaiwanToday();

    return RECURRING_CATEGORIES.map(({ category, title }) => {
      const latest = latestByCat.get(category);
      if (!latest) {
        return {
          category,
          title,
          status: 'unset',
        };
      }

      const daysRemaining = diffDaysUtc(latest.coverage_end_date, todayStr);
      let status = 'good';
      if (daysRemaining < 0) {
        status = 'overdue';
      } else if (daysRemaining <= 30) {
        status = 'due_soon';
      }

      return {
        category,
        latest_record_id: latest.id,
        title: latest.title,
        last_paid_date: latest.paid_date,
        coverage_end_date: latest.coverage_end_date,
        days_remaining: daysRemaining,
        status,
      };
    });
  },
};
