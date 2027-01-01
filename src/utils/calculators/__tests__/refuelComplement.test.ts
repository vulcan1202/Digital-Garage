import {
  computeRefuelFields,
  sanitizeTotalInput,
  type RefuelComplementInput,
} from '../refuelComplement';

/**
 * 加油「公升數／總金額」互補純函式測試（計劃 §2.7）
 *
 * 状态建模约定（与两个 Modal 的实际状态一致）：
 * - 使用者手動輸入的欄位 → 旗標 true（不得覆蓋）
 * - 系統自動補值的欄位 → 旗標 false（參與互算，可重算）
 * - 空值 → null + 旗標 false
 */

function makeInput(overrides: Partial<RefuelComplementInput> = {}): RefuelComplementInput {
  return { volume: null, total: null, price: null, ...overrides };
}

describe('refuelComplement — 加油公升數／總金額互補邏輯', () => {
  describe('決策矩陣六列全覆蓋（§2.2）', () => {
    it('列 1：V✔ T✔ → 照原值送出，不覆蓋任一已填值（P 任意）', () => {
      const res = computeRefuelFields(
        makeInput({ volume: 40, total: 1500, price: 30, volumeIsManual: true, totalIsManual: true })
      );
      expect(res).toEqual({ ok: true, volume: 40, total: 1500 });
    });

    it('列 1 補充：兩者皆手動但無價 → 仍照原值送出（互算非必需）', () => {
      const res = computeRefuelFields(
        makeInput({ volume: 40, total: 1500, price: null, volumeIsManual: true, totalIsManual: true })
      );
      expect(res).toEqual({ ok: true, volume: 40, total: 1500 });
    });

    it('列 2：V✔ T✘ P 有效 → T = Math.round(V × P) 取整', () => {
      const res = computeRefuelFields(
        makeInput({ volume: 40, total: null, price: 30.5, volumeIsManual: true })
      );
      expect(res).toEqual({ ok: true, volume: 40, total: 1220 });
    });

    it('列 3：V✘ T✔ P 有效 → V = round2(T ÷ P) 保留 2 位小數', () => {
      const res = computeRefuelFields(
        makeInput({ volume: null, total: 1500, price: 30, totalIsManual: true })
      );
      expect(res).toEqual({ ok: true, volume: 50, total: 1500 });
    });

    it('列 4：V✔ T✘ P 缺失 → autofillNoPrice，不寫入', () => {
      const res = computeRefuelFields(
        makeInput({ volume: 40, total: null, price: null, volumeIsManual: true })
      );
      expect(res).toEqual({ ok: false, error: 'autofillNoPrice' });
    });

    it('列 5：V✘ T✔ P 缺失 → autofillNoPrice，不寫入', () => {
      const res = computeRefuelFields(
        makeInput({ volume: null, total: 1500, price: null, totalIsManual: true })
      );
      expect(res).toEqual({ ok: false, error: 'autofillNoPrice' });
    });

    it('列 6：V✘ T✘ → needVolumeOrTotal（至少填其一），P 任意', () => {
      expect(computeRefuelFields(makeInput({ price: 30 }))).toEqual({
        ok: false,
        error: 'needVolumeOrTotal',
      });
      expect(computeRefuelFields(makeInput({ price: null }))).toEqual({
        ok: false,
        error: 'needVolumeOrTotal',
      });
    });
  });

  describe('四捨五入與舍入邊界', () => {
    it('T 計算 .5 採四捨五入進位：33 × 35.5 = 1171.5 → 1172', () => {
      const res = computeRefuelFields(
        makeInput({ volume: 33, total: null, price: 35.5, volumeIsManual: true })
      );
      expect(res).toEqual({ ok: true, volume: 33, total: 1172 });
    });

    it('T 計算小數部分 < .5 舍去：33 × 35.4 ≈ 1168.2 → 1168', () => {
      const res = computeRefuelFields(
        makeInput({ volume: 33, total: null, price: 35.4, volumeIsManual: true })
      );
      expect(res).toEqual({ ok: true, volume: 33, total: 1168 });
    });

    it('浮點誤差不影響取整：45.5 × 29.9 ≈ 1360.45 → 1360', () => {
      const res = computeRefuelFields(
        makeInput({ volume: 45.5, total: null, price: 29.9, volumeIsManual: true })
      );
      expect(res).toEqual({ ok: true, volume: 45.5, total: 1360 });
    });

    it('T 結果必為整數（Number.isInteger）', () => {
      const res = computeRefuelFields(
        makeInput({ volume: 40, total: null, price: 29.9, volumeIsManual: true })
      );
      expect(res.ok === true && Number.isInteger(res.total)).toBe(true);
      expect(res).toEqual({ ok: true, volume: 40, total: 1196 });
    });

    it('反向 V 保留 2 位小數：1000 ÷ 31.7 → 31.55', () => {
      const res = computeRefuelFields(
        makeInput({ volume: null, total: 1000, price: 31.7, totalIsManual: true })
      );
      expect(res).toEqual({ ok: true, volume: 31.55, total: 1000 });
    });

    it('反向 V 舍入边界：100 ÷ 3 → 33.33；100 ÷ 7 → 14.29', () => {
      expect(
        computeRefuelFields(makeInput({ volume: null, total: 100, price: 3, totalIsManual: true }))
      ).toEqual({ ok: true, volume: 33.33, total: 100 });
      expect(
        computeRefuelFields(makeInput({ volume: null, total: 100, price: 7, totalIsManual: true }))
      ).toEqual({ ok: true, volume: 14.29, total: 100 });
    });

    it('已知限制（文件化）：反向補值後 V×P 未必精確等於整數 T', () => {
      // T=1000, P=31.7 → V=31.55；31.55 × 31.7 = 1000.135 ≠ 1000（微小誤差可接受）
      const res = computeRefuelFields(
        makeInput({ volume: null, total: 1000, price: 31.7, totalIsManual: true })
      );
      expect(res.ok === true && Math.abs(res.volume * 31.7 - res.total)).toBeLessThan(1);
    });
  });

  describe('單價缺失／無效（P ≤ 0、NaN、Infinity、null）', () => {
    const invalidPricesForVolume: Array<[string, number | null]> = [
      ['P = 0', 0],
      ['P 為負', -30],
      ['P = NaN', Number.NaN],
      ['P = Infinity', Number.POSITIVE_INFINITY],
      ['P = null', null],
    ];
    it.each(invalidPricesForVolume)('僅填 V 且 %s → autofillNoPrice', (_label, price) => {
      const res = computeRefuelFields(
        makeInput({ volume: 40, total: null, price, volumeIsManual: true })
      );
      expect(res).toEqual({ ok: false, error: 'autofillNoPrice' });
    });

    const invalidPricesForTotal: Array<[string, number | null]> = [
      ['P = 0', 0],
      ['P 為負', -30],
      ['P = NaN', Number.NaN],
      ['P = null', null],
    ];
    it.each(invalidPricesForTotal)('僅填 T 且 %s → autofillNoPrice', (_label, price) => {
      const res = computeRefuelFields(
        makeInput({ volume: null, total: 1500, price, totalIsManual: true })
      );
      expect(res).toEqual({ ok: false, error: 'autofillNoPrice' });
    });
  });

  describe('非有限輸入視為未填', () => {
    it('volume = NaN 且 total 未填 → needVolumeOrTotal', () => {
      const res = computeRefuelFields(makeInput({ volume: Number.NaN, price: 30 }));
      expect(res).toEqual({ ok: false, error: 'needVolumeOrTotal' });
    });

    it('total = Infinity 且 volume 未填 → needVolumeOrTotal', () => {
      const res = computeRefuelFields(makeInput({ total: Number.POSITIVE_INFINITY, price: 30 }));
      expect(res).toEqual({ ok: false, error: 'needVolumeOrTotal' });
    });
  });

  describe('防御措施：互補結果不合理（§2.4 鐵律 3）', () => {
    it('溢出：V = 1e200（手動）× P = 1e200 → Infinity → autofillInvalidResult', () => {
      const res = computeRefuelFields(
        makeInput({ volume: 1e200, total: null, price: 1e200, volumeIsManual: true })
      );
      expect(res).toEqual({ ok: false, error: 'autofillInvalidResult' });
    });

    it('反向溢出：T = 1e300 ÷ P = 1e-300 → Infinity → autofillInvalidResult', () => {
      const res = computeRefuelFields(
        makeInput({ volume: null, total: 1e300, price: 1e-300, totalIsManual: true })
      );
      expect(res).toEqual({ ok: false, error: 'autofillInvalidResult' });
    });

    it('T = 0 且 V 未填 → 反算 V = 0 違反「公升數 > 0」→ autofillInvalidResult', () => {
      const res = computeRefuelFields(
        makeInput({ volume: null, total: 0, price: 30, totalIsManual: true })
      );
      expect(res).toEqual({ ok: false, error: 'autofillInvalidResult' });
    });

    it('V = 0（手動）→ 結果公升數 ≤ 0 → autofillInvalidResult（後端 CHECK > 0 的最前線阻擋）', () => {
      const res = computeRefuelFields(
        makeInput({ volume: 0, total: null, price: 30, volumeIsManual: true })
      );
      expect(res).toEqual({ ok: false, error: 'autofillInvalidResult' });
    });

    it('T 為負且 V 未填 → 反算 V 為負 → autofillInvalidResult', () => {
      const res = computeRefuelFields(
        makeInput({ volume: null, total: -5, price: 30, totalIsManual: true })
      );
      expect(res).toEqual({ ok: false, error: 'autofillInvalidResult' });
    });
  });

  describe('手動保護旗標（§2.2 補充規則：P 變動不得覆蓋手動值）', () => {
    it('V、T 皆手動 → 更動 P 不覆蓋任何值（40 與 1500 維持，不重算為 1400／42.86）', () => {
      const res = computeRefuelFields(
        makeInput({ volume: 40, total: 1500, price: 35, volumeIsManual: true, totalIsManual: true })
      );
      expect(res).toEqual({ ok: true, volume: 40, total: 1500 });
    });

    it('V 手動、T 自動（已有值）→ P 變動只重算 T：40 × 35 = 1400', () => {
      const res = computeRefuelFields(
        makeInput({ volume: 40, total: 1200, price: 35, volumeIsManual: true })
      );
      expect(res).toEqual({ ok: true, volume: 40, total: 1400 });
    });

    it('T 手動、V 自動（空值）→ P 變動只重算 V：1500 ÷ 35 → 42.86', () => {
      const res = computeRefuelFields(
        makeInput({ volume: null, total: 1500, price: 35, totalIsManual: true })
      );
      expect(res).toEqual({ ok: true, volume: 42.86, total: 1500 });
    });

    it('使用者清空 T（旗標重設 false）→ T 回到自動狀態，由 V × P 重新補值', () => {
      const res = computeRefuelFields(
        makeInput({ volume: 40, total: null, price: 30, volumeIsManual: true })
      );
      expect(res).toEqual({ ok: true, volume: 40, total: 1200 });
    });

    it('手動值存在但無價 → autofillNoPrice（不樂觀更新、不入隊）', () => {
      const res = computeRefuelFields(
        makeInput({ volume: 40, total: null, price: null, volumeIsManual: true })
      );
      expect(res).toEqual({ ok: false, error: 'autofillNoPrice' });
    });
  });

  describe('純函式契約', () => {
    it('相同輸入必得相同輸出（無副作用、可重入）', () => {
      const input = makeInput({ volume: 40, total: null, price: 30.5, volumeIsManual: true });
      expect(computeRefuelFields(input)).toEqual(computeRefuelFields(input));
    });

    it('不修改輸入物件', () => {
      const input = makeInput({ volume: 40, total: null, price: 30.5, volumeIsManual: true });
      const snapshot = { ...input };
      computeRefuelFields(input);
      expect(input).toEqual(snapshot);
    });

    it('錯誤代碼僅三種，且與 i18n 鍵後綴一致（fuel.validation.<code>）', () => {
      const codes = new Set(
        [
          computeRefuelFields(makeInput({})),
          computeRefuelFields(makeInput({ volume: 40 })),
          computeRefuelFields(makeInput({ volume: 1e200, price: 1e200 })),
        ].map((r) => (r.ok ? null : r.error))
      );
      expect(codes).toEqual(new Set(['needVolumeOrTotal', 'autofillNoPrice', 'autofillInvalidResult']));
    });
  });

  describe('sanitizeTotalInput — 總金額輸入層整數阻斷（僅保留 0–9）', () => {
    it('純數字原樣保留', () => {
      expect(sanitizeTotalInput('12345')).toBe('12345');
    });

    it('剝除小數點：12.5 → 125（輸入層擋掉小數）', () => {
      expect(sanitizeTotalInput('12.5')).toBe('125');
    });

    it('剝除負號：-50 → 50', () => {
      expect(sanitizeTotalInput('-50')).toBe('50');
    });

    it('剝除貨幣符號與千分位逗號：NT$1,200 → 1200', () => {
      expect(sanitizeTotalInput('NT$1,200')).toBe('1200');
    });

    it('剝除所有非數字字元：1a2b3 → 123', () => {
      expect(sanitizeTotalInput('1a2b3')).toBe('123');
    });

    it('全非數字 → 空字串', () => {
      expect(sanitizeTotalInput('abc')).toBe('');
      expect(sanitizeTotalInput('')).toBe('');
    });

    it('全形數字亦被剝除（僅 ASCII 0–9 通過）', () => {
      expect(sanitizeTotalInput('１２３')).toBe('');
    });
  });
});