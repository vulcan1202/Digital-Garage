import { NotFoundError } from './errors.js';
import { getTaiwanNowParts } from '../handlers/handleError.js';

function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export const analyticsRepository = {
  /**
   * 計算指定車輛的持有與營運成本多維度分析 (包含連續 N 個月補零序列)
   * 完全對齊 4fd5cee Go 實作
   */
  async getCostAnalytics(pool, userId, vehicleId, months = 12) {
    const safeMonths = Math.min(60, Math.max(1, Number.isInteger(months) ? months : 12));

    // 1. 查詢車輛基準資訊並嚴格校驗所有權
    const vRes = await pool.query(
      `SELECT id, initial_mileage, current_mileage, purchase_price
       FROM "Vehicles"
       WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('查無此車輛或無存取權限');
    }
    const vehicle = vRes.rows[0];
    const initialMileage = Number(vehicle.initial_mileage) || 0;
    const currentMileage = Number(vehicle.current_mileage) || 0;
    const purchasePrice = vehicle.purchase_price !== null && vehicle.purchase_price !== undefined
      ? Number(vehicle.purchase_price)
      : null;

    // 2. 一次性取得四大維度之歷史總花費 (嚴格拆分 maintenance 與 repair，不含 RecurringExpenses)
    const totalsQuery = `
      SELECT 
        COALESCE((SELECT SUM(total_cost) FROM "Refuels" WHERE vehicle_id = $1), 0)::float8 AS fuel_total,
        COALESCE((SELECT SUM(CASE WHEN record_type = 'maintenance' THEN cost ELSE 0 END) FROM "MaintenanceRecords" WHERE vehicle_id = $1), 0)::float8 AS maintenance_total,
        COALESCE((SELECT SUM(CASE WHEN record_type = 'repair' THEN cost ELSE 0 END) FROM "MaintenanceRecords" WHERE vehicle_id = $1), 0)::float8 AS repair_total,
        COALESCE((SELECT SUM(COALESCE(purchase_price, 0) + COALESCE(install_price, 0)) FROM "Modifications" WHERE vehicle_id = $1), 0)::float8 AS modification_total;
    `;
    const totalsRes = await pool.query(totalsQuery, [vehicleId]);
    const totalsRow = totalsRes.rows[0];

    // 3. 生成連續 N 個月的 YYYY-MM 序列 (依台灣時間 UTC+8 當月 1 號往前推 safeMonths - 1 個月)
    const { year, month } = getTaiwanNowParts();
    const startDateUtc = new Date(Date.UTC(year, month - 1 - (safeMonths - 1), 1));
    const startDateStr = startDateUtc.toISOString().slice(0, 10);

    const monthList = [];
    for (let i = 0; i < safeMonths; i++) {
      const mDate = new Date(Date.UTC(startDateUtc.getUTCFullYear(), startDateUtc.getUTCMonth() + i, 1));
      const ym = `${mDate.getUTCFullYear()}-${String(mDate.getUTCMonth() + 1).padStart(2, '0')}`;
      monthList.push(ym);
    }

    // 4. 單一 SQL 聚合查詢近 N 個月各月份支出
    // - purchase_price 依 purchase_date 歸屬月份
    // - install_price 依 install_date 歸屬月份
    // - 日期為 NULL 時不歸入任何月份
    const monthlyQuery = `
      WITH monthly_expenses AS (
        SELECT 
          to_char(date_trunc('month', refuel_date), 'YYYY-MM') AS ym,
          total_cost AS amount,
          'fuel' AS category
        FROM "Refuels"
        WHERE vehicle_id = $1 AND refuel_date >= $2::date

        UNION ALL

        SELECT 
          to_char(date_trunc('month', service_date), 'YYYY-MM') AS ym,
          cost AS amount,
          record_type::text AS category
        FROM "MaintenanceRecords"
        WHERE vehicle_id = $1 AND service_date >= $2::date

        UNION ALL

        SELECT 
          to_char(date_trunc('month', purchase_date), 'YYYY-MM') AS ym,
          purchase_price AS amount,
          'modification' AS category
        FROM "Modifications"
        WHERE vehicle_id = $1 
          AND purchase_date IS NOT NULL 
          AND purchase_date >= $2::date
          AND purchase_price > 0

        UNION ALL

        SELECT 
          to_char(date_trunc('month', install_date), 'YYYY-MM') AS ym,
          install_price AS amount,
          'modification' AS category
        FROM "Modifications"
        WHERE vehicle_id = $1 
          AND install_date IS NOT NULL 
          AND install_date >= $2::date
          AND install_price > 0
      )
      SELECT 
        ym,
        COALESCE(SUM(CASE WHEN category = 'fuel' THEN amount ELSE 0 END), 0)::float8 AS fuel,
        COALESCE(SUM(CASE WHEN category = 'maintenance' THEN amount ELSE 0 END), 0)::float8 AS maintenance,
        COALESCE(SUM(CASE WHEN category = 'repair' THEN amount ELSE 0 END), 0)::float8 AS repair,
        COALESCE(SUM(CASE WHEN category = 'modification' THEN amount ELSE 0 END), 0)::float8 AS modification
      FROM monthly_expenses
      GROUP BY ym;
    `;
    const monthlyRes = await pool.query(monthlyQuery, [vehicleId, startDateStr]);
    const dbMonths = new Map();
    for (const row of monthlyRes.rows) {
      dbMonths.set(row.ym, row);
    }

    // 5. 補零對齊 (Zero-fill)
    const monthlyTrend = monthList.map((ym) => {
      const agg = dbMonths.get(ym) || {};
      const f = round2(agg.fuel);
      const m = round2(agg.maintenance);
      const rep = round2(agg.repair);
      const mod = round2(agg.modification);
      return {
        year_month: ym,
        fuel: f,
        maintenance: m,
        repair: rep,
        modification: mod,
        total: round2(f + m + rep + mod),
      };
    });

    // 6. 指標計算與邊界防護
    const fuelTotal = round2(totalsRow.fuel_total);
    const maintTotal = round2(totalsRow.maintenance_total);
    const repairTotal = round2(totalsRow.repair_total);
    const modTotal = round2(totalsRow.modification_total);
    const operationalTotal = round2(fuelTotal + maintTotal + repairTotal + modTotal);

    const categoryBreakdown = {
      fuel: fuelTotal,
      maintenance: maintTotal,
      repair: repairTotal,
      modification: modTotal,
      total: operationalTotal,
    };

    const totalOwnershipCost = purchasePrice !== null && purchasePrice >= 0
      ? round2(purchasePrice + operationalTotal)
      : null;

    const deltaMileage = currentMileage - initialMileage;
    const costPerKm = deltaMileage > 0 ? round2(operationalTotal / deltaMileage) : null;
    const fuelCostPerKm = deltaMileage > 0 ? round2(fuelTotal / deltaMileage) : null;

    return {
      vehicle_id: vehicleId,
      total_operational_cost: operationalTotal,
      total_ownership_cost: totalOwnershipCost,
      cost_per_km: costPerKm,
      fuel_cost_per_km: fuelCostPerKm,
      total_distance_km: deltaMileage,
      category_breakdown: categoryBreakdown,
      monthly_trend: monthlyTrend,
    };
  },
};
