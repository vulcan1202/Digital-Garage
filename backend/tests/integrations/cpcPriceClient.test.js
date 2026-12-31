import { describe, it, expect, vi } from 'vitest';
import {
  fetchCpcRetailPrices,
  normalizeCpcPrices,
  parseRocDate,
  CPC_OPEN_DATA_URL,
  CPC_SOURCE,
} from '../../src/integrations/cpcPriceClient.js';

/** 建構與中油開放資料相同形狀的原始列（含實際的「元/ 公升」空白） */
function buildRawRow(productName, price, rocDate, overrides = {}) {
  return {
    型別名稱: '汽柴油零售',
    產品編號: '113F TEST',
    產品名稱: productName,
    包裝: '散裝',
    銷售對象: '一般自用客戶',
    交貨地點: '中油自營站',
    計價單位: '元/ 公升',
    參考牌價_金額: price,
    營業稅_稅捐: 5,
    貨物稅: '內含',
    牌價生效日期: rocDate,
    備註: '',
    ...overrides,
  };
}

function buildRawFixture(rocDate = '1151228', overrides = {}) {
  return [
    buildRawRow('98無鉛汽油', 34.7, rocDate),
    buildRawRow('95無鉛汽油', 32.7, rocDate),
    buildRawRow('92無鉛汽油', 31.2, rocDate),
    buildRawRow('酒精汽油', 32.7, rocDate),
    buildRawRow('95E3酒精汽油', 32.7, rocDate),
    buildRawRow('超級柴油', 29.9, rocDate),
    buildRawRow('海運輕柴油', 29900, rocDate, { 計價單位: '元/ 公秉' }),
    buildRawRow('海運重柴油', 29400, rocDate, { 計價單位: '元/ 公秉' }),
    buildRawRow('燃料油', 999, rocDate, { 型別名稱: '燃料油' }),
    ...(overrides.extraRows ?? []),
  ];
}

describe('parseRocDate', () => {
  it('民國 7 碼轉西元 YYYY-MM-DD', () => {
    expect(parseRocDate('1151228')).toBe('2026-12-28');
    expect(parseRocDate(1151228)).toBe('2026-12-28');
    expect(parseRocDate('1140101')).toBe('2025-01-01');
  });

  it('非法日期或格式回傳 null', () => {
    expect(parseRocDate('1151301')).toBeNull();
    expect(parseRocDate('1150230')).toBeNull();
    expect(parseRocDate('abc')).toBeNull();
    expect(parseRocDate('')).toBeNull();
    expect(parseRocDate(null)).toBeNull();
    expect(parseRocDate(undefined)).toBeNull();
  });
});

describe('normalizeCpcPrices', () => {
  it('只保留 4 種可對應零售油品並轉為正規化列', () => {
    const rows = normalizeCpcPrices(buildRawFixture());

    expect(rows).toEqual([
      { source: CPC_SOURCE, fuel_type: 'gasoline_92', price_per_unit: 31.2, effective_date: '2026-12-28', raw_product_name: '92無鉛汽油' },
      { source: CPC_SOURCE, fuel_type: 'gasoline_95', price_per_unit: 32.7, effective_date: '2026-12-28', raw_product_name: '95無鉛汽油' },
      { source: CPC_SOURCE, fuel_type: 'gasoline_98', price_per_unit: 34.7, effective_date: '2026-12-28', raw_product_name: '98無鉛汽油' },
      { source: CPC_SOURCE, fuel_type: 'diesel', price_per_unit: 29.9, effective_date: '2026-12-28', raw_product_name: '超級柴油' },
    ]);
  });

  it('排除酒精汽油、海運柴油（元/公秉）與其他類別，不編造 premium_diesel', () => {
    const rows = normalizeCpcPrices(buildRawFixture());
    expect(rows.map((r) => r.fuel_type)).toEqual(['gasoline_92', 'gasoline_95', 'gasoline_98', 'diesel']);
    expect(rows.some((r) => r.fuel_type === 'premium_diesel')).toBe(false);
  });

  it('同一油品重複列時保留最新生效日', () => {
    const raw = [
      ...buildRawFixture('1151221', {
        extraRows: [buildRawRow('95無鉛汽油', 33.1, '1151228')],
      }),
    ];
    const rows = normalizeCpcPrices(raw);
    const p95 = rows.find((r) => r.fuel_type === 'gasoline_95');
    expect(p95.price_per_unit).toBe(33.1);
    expect(p95.effective_date).toBe('2026-12-28');
  });

  it('略過金額非正數、缺生效日或格式異常的列', () => {
    const raw = [
      buildRawRow('92無鉛汽油', 0, '1151228'),
      buildRawRow('95無鉛汽油', -1, '1151228'),
      buildRawRow('98無鉛汽油', 34.7, 'bad-date'),
      buildRawRow('超級柴油', 29.9, '1151228'),
      null,
      'oops',
    ];
    const rows = normalizeCpcPrices(raw);
    expect(rows).toHaveLength(1);
    expect(rows[0].fuel_type).toBe('diesel');
  });

  it('非陣列輸入回傳空陣列', () => {
    expect(normalizeCpcPrices(null)).toEqual([]);
    expect(normalizeCpcPrices(undefined)).toEqual([]);
    expect(normalizeCpcPrices({})).toEqual([]);
    expect(normalizeCpcPrices('text')).toEqual([]);
  });
});

describe('fetchCpcRetailPrices', () => {
  it('成功抓取並正規化，且請求帶上 Accept 與逾時 signal', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => buildRawFixture() }));
    const rows = await fetchCpcRetailPrices({ fetchImpl });

    expect(rows).toHaveLength(4);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(CPC_OPEN_DATA_URL);
    expect(init.headers.Accept).toBe('application/json');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('HTTP 非 2xx 降級為空陣列', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) }));
    await expect(fetchCpcRetailPrices({ fetchImpl })).resolves.toEqual([]);
  });

  it('非合法 JSON 降級為空陣列', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    }));
    await expect(fetchCpcRetailPrices({ fetchImpl })).resolves.toEqual([]);
  });

  it('網路錯誤降級為空陣列', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(fetchCpcRetailPrices({ fetchImpl })).resolves.toEqual([]);
  });

  it('上游卡住時由 AbortSignal.timeout 中止並降級為空陣列', async () => {
    const fetchImpl = vi.fn(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
        })
    );
    const rows = await fetchCpcRetailPrices({ fetchImpl, timeoutMs: 20 });
    expect(rows).toEqual([]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
