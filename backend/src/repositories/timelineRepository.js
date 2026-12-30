import { NotFoundError } from './errors.js';

export const timelineRepository = {
  async getTimeline(pool, userId, vehicleId, limit = 50, offset = 0) {
    const vRes = await pool.query(
      `SELECT 1 FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }

    const query = `
      SELECT * FROM (
        SELECT 
          'refuel' AS event_type,
          id,
          to_char(refuel_date, 'YYYY-MM-DD') AS event_date,
          mileage,
          COALESCE(fuel_type, '加油') AS title,
          total_cost AS cost,
          json_build_object('volume', volume, 'price_per_unit', price_per_unit, 'fuel_type', fuel_type) AS metadata,
          created_at
        FROM "Refuels"
        WHERE vehicle_id = $1

        UNION ALL

        SELECT 
          'maintenance' AS event_type,
          id,
          to_char(service_date, 'YYYY-MM-DD') AS event_date,
          mileage,
          item_name AS title,
          cost,
          json_build_object('record_type', record_type, 'shop_name', shop_name, 'note', note) AS metadata,
          created_at
        FROM "MaintenanceRecords"
        WHERE vehicle_id = $1

        UNION ALL

        SELECT 
          'modification' AS event_type,
          id,
          to_char(COALESCE(install_date, purchase_date), 'YYYY-MM-DD') AS event_date,
          install_mileage AS mileage,
          item_name AS title,
          (COALESCE(purchase_price, 0) + COALESCE(install_price, 0)) AS cost,
          json_build_object('category', category, 'brand', brand, 'model', model, 'shop_name', shop_name, 'note', note) AS metadata,
          created_at
        FROM "Modifications"
        WHERE vehicle_id = $1

        UNION ALL

        SELECT 
          'recurring_expense' AS event_type,
          id,
          to_char(paid_date, 'YYYY-MM-DD') AS event_date,
          NULL::integer AS mileage,
          title,
          amount AS cost,
          json_build_object('category', category, 'coverage_start_date', to_char(coverage_start_date, 'YYYY-MM-DD'), 'coverage_end_date', to_char(coverage_end_date, 'YYYY-MM-DD')) AS metadata,
          created_at
        FROM "RecurringExpenses"
        WHERE vehicle_id = $1
      ) AS timeline
      ORDER BY event_date DESC NULLS LAST, created_at DESC
      LIMIT $2 OFFSET $3;
    `;

    const res = await pool.query(query, [vehicleId, limit, offset]);
    return res.rows;
  },
};
