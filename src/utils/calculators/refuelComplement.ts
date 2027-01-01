/**
 * 加油「公升數／總金額」互補計算器（純函式）
 * 零依賴、無副作用、相同輸入必得相同輸出
 *
 * 決策矩陣（V=公升數、T=總金額、P=每公升單價）：
 * | V | T | P          | 行為                                |
 * |---|---|------------|-------------------------------------|
 * | ✔ | ✔ | 任意       | 照原值送出，不覆蓋任一已填值          |
 * | ✔ | ✘ | 有效 (>0)  | T = Math.round(V × P)（四捨五入至整數）|
 * | ✘ | ✔ | 有效 (>0)  | V = round2(T ÷ P)（保留 2 位小數）    |
 * | ✔ | ✘ | 缺失／無效 | 回報錯誤 autofillNoPrice，不寫入      |
 * | ✘ | ✔ | 缺失／無效 | 回報錯誤 autofillNoPrice，不寫入      |
 * | ✘ | ✘ | 任意       | 回報錯誤 needVolumeOrTotal，不寫入    |
 *
 * 手動保護旗標（volumeIsManual / totalIsManual）：
 * - 旗標為 true 的欄位代表「使用者手動輸入」，互算結果「不得覆蓋」。
 * - 旗標為 false（空值／自動補值狀態）的欄位才參與自動互算。
 * - 使用者清空欄位後應將旗標重設為 false，使該欄位回到自動狀態重新參與互算。
 */

/** 互補失敗錯誤代碼（由呼叫端映射至 i18n 錯誤訊息鍵） */
export type RefuelComplementErrorCode =
  | 'needVolumeOrTotal'
  | 'autofillNoPrice'
  | 'autofillInvalidResult';

export interface RefuelComplementInput {
  /** 公升數；null／NaN／Infinity 視為未填 */
  volume: number | null;
  /** 總金額；null／NaN／Infinity 視為未填 */
  total: number | null;
  /** 每公升單價；null／NaN／<=0 視為缺失或無效 */
  price: number | null;
  /** 公升數是否為使用者手動輸入（true 時不覆蓋）；預設 false */
  volumeIsManual?: boolean;
  /** 總金額是否為使用者手動輸入（true 時不覆蓋）；預設 false */
  totalIsManual?: boolean;
}

export type RefuelComplementResult =
  | { ok: true; volume: number; total: number }
  | { ok: false; error: RefuelComplementErrorCode };

/** 保留 2 位小數（貼合 DB decimal(10,2)） */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** 數值是否「有填且可用」（有限數） */
function isPresent(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** 單價是否有效（存在、有限、>0） */
function isValidPrice(price: number | null | undefined): price is number {
  return typeof price === 'number' && Number.isFinite(price) && price > 0;
}

/**
 * 計算加油紀錄的最終「公升數／總金額」。
 * 鐵律 1：V、T 皆空 → 錯誤（至少填其一）。
 * 鐵律 2：僅填其一且無有效單價 → 錯誤（無從互算，不寫入）。
 * 鐵律 3：互算結果非有限數或非正 → 錯誤（自動計算結果不合理）。
 * 鐵律 4：手動欄位不覆蓋；僅空值／自動狀態欄位參與互算。
 */
export function computeRefuelFields(
  input: RefuelComplementInput
): RefuelComplementResult {
  const volume = isPresent(input.volume) ? input.volume : null;
  const total = isPresent(input.total) ? input.total : null;
  const price = isPresent(input.price) ? input.price : null;
  const volumeIsManual = input.volumeIsManual === true;
  const totalIsManual = input.totalIsManual === true;

  // 鐵律 1：兩者皆空 → 至少填其一
  if (volume === null && total === null) {
    return { ok: false, error: 'needVolumeOrTotal' };
  }

  const hasValidPrice = isValidPrice(price);
  let newVolume: number | null = volume;
  let newTotal: number | null = total;

  // 公升數：手動 → 保留原值；自動 → 由總金額與單價互算（2 位小數）
  if (!volumeIsManual) {
    if (total !== null && hasValidPrice) {
      newVolume = round2(total / price);
    } else {
      newVolume = null;
    }
  }

  // 總金額：手動 → 保留原值；自動 → 由公升數與單價互算（四捨五入至整數）
  if (!totalIsManual) {
    if (volume !== null && hasValidPrice) {
      newTotal = Math.round(volume * price);
    } else {
      newTotal = null;
    }
  }

  // 鐵律 2：互補後仍缺資料 → 區分原因回報錯誤
  if (newVolume === null || newTotal === null) {
    const missingBecauseNoPrice =
      !hasValidPrice && (volume !== null || total !== null);
    if (missingBecauseNoPrice) {
      return { ok: false, error: 'autofillNoPrice' };
    }
    return { ok: false, error: 'autofillInvalidResult' };
  }

  // 鐵律 3：防呆——結果必須為有限數且公升數 > 0
  if (
    !Number.isFinite(newVolume) ||
    !Number.isFinite(newTotal) ||
    newVolume <= 0
  ) {
    return { ok: false, error: 'autofillInvalidResult' };
  }

  return { ok: true, volume: newVolume, total: newTotal };
}

/**
 * 總金額輸入過濾：僅保留 0–9 數字字元（TWD 最小單位為 1 元，整數輸入）。
 * 剝除小數點、負號與所有非數字字元。
 */
export function sanitizeTotalInput(text: string): string {
  return text.replace(/[^0-9]/g, '');
}