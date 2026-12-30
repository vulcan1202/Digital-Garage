import { NotFoundError } from './errors.js';

export const timelineRepository = {
  /**
   * 依車輛 ID 與分頁參數查詢 vehicle_timeline View
   * 對齊 4fd5cee Go 實作與前端 VehicleTimelineRow 型別
   */
  async getTimeline(pool, userId, vehicleId, limit = 20, offset = 0) {
    const vRes = await pool.query(
      `SELECT id FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('查無此車輛或無存取權限');
    }

    const safeLimit = limit > 0 ? limit : 20;
    const safeOffset = offset >= 0 ? offset : 0;

    const query = `
      SELECT 
        vehicle_id, event_type, event_id,
        to_char(event_date, 'YYYY-MM-DD') AS event_date,
        mileage, cost, title, description, created_at
      FROM vehicle_timeline
      WHERE vehicle_id = $1
      ORDER BY event_date DESC, mileage DESC NULLS LAST, created_at DESC, event_id DESC
      LIMIT $2 OFFSET $3;
    `;

    const res = await pool.query(query, [vehicleId, safeLimit, safeOffset]);
    return res.rows;
  },
};
