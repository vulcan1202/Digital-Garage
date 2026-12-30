import pg from 'pg';

const { Pool, types } = pg;

// 全域將 PostgreSQL numeric/decimal (OID 1700) 解析為 JavaScript number (float8)
// 避免 pg 預設回傳字串造成前端嚴格型別判斷失效
types.setTypeParser(1700, (val) => (val === null ? null : parseFloat(val)));

/**
 * 取得 PostgreSQL Pool 實例
 * 優先使用 Cloudflare Hyperdrive，其次使用 DATABASE_URL
 * @param {Record<string, any>} env
 * @returns {pg.Pool | null}
 */
export function getPool(env) {
  const connectionString = env.HYPERDRIVE?.connectionString || env.DATABASE_URL;
  if (!connectionString) {
    return null;
  }

  return new Pool({
    connectionString,
    max: 5,
  });
}

/**
 * 執行資料庫查詢並在結束後釋放連線池
 * @template T
 * @param {Record<string, any>} env
 * @param {(pool: pg.Pool) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withPool(env, fn) {
  const pool = getPool(env);
  if (!pool) {
    throw new Error('DATABASE_URL or HYPERDRIVE binding is not configured');
  }
  try {
    return await fn(pool);
  } finally {
    await pool.end();
  }
}
