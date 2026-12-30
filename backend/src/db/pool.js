import pg from 'pg';

const { Pool } = pg;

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
