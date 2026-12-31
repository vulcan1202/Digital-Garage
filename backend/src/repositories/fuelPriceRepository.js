/**
 * 油品參考牌價 (FuelPrices) 資料存取
 *
 * 注意：pg 預設會將 date 欄位轉為 JS Date（含時區位移風險），
 * 所有對外查詢一律以 to_char(effective_date, 'YYYY-MM-DD') 輸出字串。
 */

function formatTaiwanDate(date = new Date()) {
  const tw = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return tw.toISOString().slice(0, 10);
}

export const fuelPriceRepository = {
  /**
   * 批次寫入／更新牌價快照（以 source + fuel_type + effective_date 為唯一鍵）
   * @param {import('pg').Pool} pool
   * @param {Array<{ source?: string, fuel_type: string, price_per_unit: number, effective_date: string, raw_product_name?: string | null }>} rows
   * @returns {Promise<number>} 寫入筆數
   */
  async upsertFuelPrices(pool, rows) {
    if (!Array.isArray(rows) || rows.length === 0) return 0;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      let count = 0;
      for (const row of rows) {
        await client.query(
          `INSERT INTO "FuelPrices" (
             source, fuel_type, price_per_unit, effective_date, raw_product_name, fetched_at
           ) VALUES ($1, $2, $3, $4, $5, now())
           ON CONFLICT (source, fuel_type, effective_date)
           DO UPDATE SET
             price_per_unit = EXCLUDED.price_per_unit,
             raw_product_name = EXCLUDED.raw_product_name,
             fetched_at = now();`,
          [
            row.source ?? 'cpc',
            row.fuel_type,
            row.price_per_unit,
            row.effective_date,
            row.raw_product_name ?? null,
          ]
        );
        count += 1;
      }
      await client.query('COMMIT');
      return count;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  /**
   * 取得指定日期（含）以前，每一油品最新生效的牌價
   * @param {import('pg').Pool} pool
   * @param {string} date YYYY-MM-DD
   * @param {string} [source]
   * @returns {Promise<Array<{ fuel_type: string, price_per_unit: number, effective_date: string }>>}
   */
  async getEffectivePrices(pool, date, source = 'cpc') {
    const res = await pool.query(
      `SELECT DISTINCT ON (fuel_type)
         fuel_type,
         price_per_unit,
         to_char(effective_date, 'YYYY-MM-DD') AS effective_date
       FROM "FuelPrices"
       WHERE source = $1 AND effective_date <= $2::date
       ORDER BY fuel_type, effective_date DESC;`,
      [source, date]
    );
    return res.rows;
  },

  /**
   * 取得新鮮度判斷所需資訊
   * - latestEffectiveDate：來源中 <= 指定今日 的最新生效日
   * - lastFetchedAt：來源中最近一次成功抓取時間（所有列之 MAX(fetched_at)，含未生效列）
   * @param {import('pg').Pool} pool
   * @param {string} [today] YYYY-MM-DD（台灣今日）
   * @param {string} [source]
   * @returns {Promise<{ latestEffectiveDate: string | null, lastFetchedAt: Date | null }>}
   */
  async getPriceCoverage(pool, today = formatTaiwanDate(), source = 'cpc') {
    const res = await pool.query(
      `SELECT
         to_char(MAX(effective_date) FILTER (WHERE effective_date <= $2::date), 'YYYY-MM-DD') AS latest_effective_date,
         MAX(fetched_at) AS last_fetched_at
       FROM "FuelPrices"
       WHERE source = $1;`,
      [source, today]
    );
    const row = res.rows[0] ?? {};
    return {
      latestEffectiveDate: row.latest_effective_date ?? null,
      lastFetchedAt: row.last_fetched_at ?? null,
    };
  },
};
