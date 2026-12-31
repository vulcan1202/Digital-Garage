/**
 * 台灣中油開放資料 — 汽柴油零售牌價抓取與正規化
 *
 * 資料來源：https://data.gov.tw/dataset/166537（政府資料開放授權條款第 1 版）
 * 端點特性：免金鑰、無 CORS header、僅提供「最新一組」牌價；
 * 每週日中午公告、週一 00:00 生效，週日下午回應可能已帶下週一生效日。
 */

export const CPC_SOURCE = 'cpc';
export const CPC_OPEN_DATA_URL = 'https://vipmbr.cpc.com.tw/opendata/sixtypeoillistprice';
export const CPC_FETCH_TIMEOUT_MS = 4000;

/** 中油零售產品名稱 -> 本系統 FuelType（僅 4 種可精確對應；其餘一律略過） */
export const CPC_PRODUCT_TO_FUEL_TYPE = Object.freeze({
  '92無鉛汽油': 'gasoline_92',
  '95無鉛汽油': 'gasoline_95',
  '98無鉛汽油': 'gasoline_98',
  '超級柴油': 'diesel',
});

const FUEL_TYPE_ORDER = ['gasoline_92', 'gasoline_95', 'gasoline_98', 'diesel'];

/**
 * 解析民國年日期（7 碼：yyyMMdd，如 1151228）為 ISO 日期字串 YYYY-MM-DD
 * @param {unknown} raw
 * @returns {string | null}
 */
export function parseRocDate(raw) {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  const match = /^(\d{2,3})(\d{2})(\d{2})$/.exec(text);
  if (!match) return null;

  const year = Number(match[1]) + 1911;
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * 將中油開放資料原始 JSON 正規化為 FuelPrices 寫入列
 * 任何格式異常的列一律略過，不編造數字。
 * @param {unknown} raw
 * @returns {Array<{ source: string, fuel_type: string, price_per_unit: number, effective_date: string, raw_product_name: string }>}
 */
export function normalizeCpcPrices(raw) {
  if (!Array.isArray(raw)) return [];

  const byFuelType = new Map();

  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;

    const category = String(row['型別名稱'] ?? '').trim();
    if (category !== '汽柴油零售') continue;

    const unit = String(row['計價單位'] ?? '').replace(/\s+/g, '');
    if (unit !== '元/公升') continue;

    const productName = String(row['產品名稱'] ?? '').trim();
    const fuelType = CPC_PRODUCT_TO_FUEL_TYPE[productName];
    if (!fuelType) continue;

    const rawPrice = row['參考牌價_金額'];
    const price = typeof rawPrice === 'number' ? rawPrice : parseFloat(String(rawPrice ?? '').trim());
    if (!Number.isFinite(price) || price <= 0) continue;

    const effectiveDate = parseRocDate(row['牌價生效日期']);
    if (!effectiveDate) continue;

    const existing = byFuelType.get(fuelType);
    if (!existing || effectiveDate > existing.effective_date) {
      byFuelType.set(fuelType, {
        source: CPC_SOURCE,
        fuel_type: fuelType,
        price_per_unit: Math.round(price * 100) / 100,
        effective_date: effectiveDate,
        raw_product_name: productName,
      });
    }
  }

  return FUEL_TYPE_ORDER
    .filter((fuelType) => byFuelType.has(fuelType))
    .map((fuelType) => byFuelType.get(fuelType));
}

/**
 * 抓取中油最新零售牌價（4 秒逾時，任何錯誤皆降級為空陣列）
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number }} [options]
 * @returns {Promise<Array<{ source: string, fuel_type: string, price_per_unit: number, effective_date: string, raw_product_name: string }>>}
 */
export async function fetchCpcRetailPrices(options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? CPC_FETCH_TIMEOUT_MS;

  try {
    const response = await fetchImpl(CPC_OPEN_DATA_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      console.warn(`[cpcPriceClient] 中油開放資料回應 HTTP ${response.status}`);
      return [];
    }

    let raw;
    try {
      raw = await response.json();
    } catch (parseErr) {
      console.warn('[cpcPriceClient] 中油開放資料非合法 JSON', parseErr);
      return [];
    }

    const rows = normalizeCpcPrices(raw);
    if (rows.length === 0) {
      console.warn('[cpcPriceClient] 中油開放資料無可用零售油品列');
    }
    return rows;
  } catch (err) {
    // 逾時 (AbortSignal.timeout)、網路錯誤、DNS 失敗等一律降級
    console.warn('[cpcPriceClient] 抓取中油牌價失敗，降級使用既有快照', err);
    return [];
  }
}
