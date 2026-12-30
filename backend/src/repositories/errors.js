export class NotFoundError extends Error {
  constructor(message = 'Resource not found') {
    super(message);
    this.name = 'NotFoundError';
    this.code = 'NOT_FOUND';
  }
}

export class ConflictError extends Error {
  constructor(message = 'Resource conflict') {
    super(message);
    this.name = 'ConflictError';
    this.code = 'CONFLICT';
  }
}

/**
 * 原子同步車輛最高里程
 * @param {import('pg').PoolClient | import('pg').Pool} client
 * @param {number} vehicleId
 * @param {string} userId
 */
export async function syncVehicleMileage(client, vehicleId, userId) {
  const query = `
    UPDATE "Vehicles"
    SET current_mileage = GREATEST(
      initial_mileage,
      COALESCE((SELECT MAX(mileage) FROM "Refuels" WHERE vehicle_id = $1), 0),
      COALESCE((SELECT MAX(mileage) FROM "MaintenanceRecords" WHERE vehicle_id = $1), 0),
      COALESCE((SELECT MAX(install_mileage) FROM "Modifications" WHERE vehicle_id = $1), 0)
    ),
    updated_at = now()
    WHERE id = $1 AND user_id = $2
    RETURNING current_mileage;
  `;
  const res = await client.query(query, [vehicleId, userId]);
  if (res.rowCount === 0) {
    throw new NotFoundError('車輛不存在或無權限');
  }
  return res.rows[0].current_mileage;
}
