import { NotFoundError } from './errors.js';

export const analyticsRepository = {
  async getCostAnalytics(pool, userId, vehicleId, startDate = null, endDate = null) {
    const vRes = await pool.query(
      `SELECT id, initial_mileage, current_mileage, purchase_price FROM "Vehicles" WHERE id = $1 AND user_id = $2;`,
      [vehicleId, userId]
    );
    if (vRes.rowCount === 0) {
      throw new NotFoundError('車輛不存在');
    }
    const vehicle = vRes.rows[0];

    const dateFilter = (col) => {
      if (startDate && endDate) return `AND ${col} BETWEEN $2 AND $3`;
      if (startDate) return `AND ${col} >= $2`;
      if (endDate) return `AND ${col} <= $2`;
      return '';
    };

    const params = [vehicleId];
    if (startDate) params.push(startDate);
    if (endDate) params.push(endDate);

    const [refuelRes, maintRes, modRes, recRes] = await Promise.all([
      pool.query(`SELECT COALESCE(SUM(total_cost), 0)::float8 AS total, COALESCE(SUM(volume), 0)::float8 AS volume, COUNT(*)::int AS count FROM "Refuels" WHERE vehicle_id = $1 ${dateFilter('refuel_date')};`, params),
      pool.query(`SELECT COALESCE(SUM(cost), 0)::float8 AS total, COUNT(*)::int AS count FROM "MaintenanceRecords" WHERE vehicle_id = $1 ${dateFilter('service_date')};`, params),
      pool.query(`SELECT COALESCE(SUM(COALESCE(purchase_price, 0) + COALESCE(install_price, 0)), 0)::float8 AS total, COUNT(*)::int AS count FROM "Modifications" WHERE vehicle_id = $1 ${dateFilter('COALESCE(install_date, purchase_date)')};`, params),
      pool.query(`SELECT COALESCE(SUM(amount), 0)::float8 AS total, COUNT(*)::int AS count FROM "RecurringExpenses" WHERE vehicle_id = $1 ${dateFilter('paid_date')};`, params),
    ]);

    const refuelCost = refuelRes.rows[0].total;
    const maintenanceCost = maintRes.rows[0].total;
    const modificationCost = modRes.rows[0].total;
    const recurringCost = recRes.rows[0].total;
    const totalCost = refuelCost + maintenanceCost + modificationCost + recurringCost;

    const totalDistance = Math.max(0, (vehicle.current_mileage || 0) - (vehicle.initial_mileage || 0));
    const costPerKm = totalDistance > 0 ? totalCost / totalDistance : 0;

    return {
      vehicle_id: vehicleId,
      total_cost: totalCost,
      total_distance_km: totalDistance,
      cost_per_km: Number(costPerKm.toFixed(2)),
      breakdown: {
        refuel: { total: refuelCost, volume: refuelRes.rows[0].volume, count: refuelRes.rows[0].count },
        maintenance: { total: maintenanceCost, count: maintRes.rows[0].count },
        modification: { total: modificationCost, count: modRes.rows[0].count },
        recurring_expense: { total: recurringCost, count: recRes.rows[0].count },
      },
    };
  },
};
