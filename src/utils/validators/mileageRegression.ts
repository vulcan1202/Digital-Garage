/**
 * 里程倒退檢查（純函式）
 * 零依賴、無副作用：從時間軸事件列（vehicle_timeline View）中找出
 * 「依日期最近的一筆具里程記錄」，供保存時擋下里程倒退的新增／編輯。
 *
 * 資料語義：
 * - recurring_expense 事件 mileage 恆為 NULL（一律忽略）
 * - modification 使用 install_mileage、purchase 使用 initial_mileage（皆可能為 NULL）
 * - event_date 為 ISO 日期字串（YYYY-MM-DD），可直接以字串比較新舊
 */
import type { TimelineEventType, VehicleTimelineRow } from '../../types/database';

/** 倒退檢查所需的最小事件列欄位 */
export type TimelineMileageEvent = Pick<VehicleTimelineRow, 'event_type' | 'event_id' | 'event_date' | 'mileage'>;

export interface LatestMileageRef {
  eventType: TimelineEventType;
  eventId: number;
  /** ISO 日期（YYYY-MM-DD） */
  eventDate: string;
  mileage: number;
}

export interface MileageRegressionOptions {
  /** 編輯模式排除自身記錄：需事件型別與事件 ID 同時符合才排除 */
  excludeEventType?: TimelineEventType;
  excludeEventId?: number;
}

/**
 * 掃描時間軸事件列，回傳「依日期最近的一筆有效里程記錄」。
 * - mileage 為 null／NaN／負數 → 忽略
 * - 沒有有效里程記錄時回傳 null（呼叫端應跳過倒退阻擋）
 * - 日期相同時保留輸入順序（呼叫端傳入已依 event_date DESC 排序的列）
 */
export function findLatestMileageRef(
  rows: TimelineMileageEvent[],
  options: MileageRegressionOptions = {}
): LatestMileageRef | null {
  let latest: LatestMileageRef | null = null;

  for (const row of rows) {
    if (row.mileage == null || !Number.isFinite(row.mileage) || row.mileage < 0) {
      continue;
    }
    if (
      options.excludeEventId != null &&
      row.event_type === options.excludeEventType &&
      row.event_id === options.excludeEventId
    ) {
      continue;
    }
    if (latest === null || row.event_date > latest.eventDate) {
      latest = {
        eventType: row.event_type,
        eventId: row.event_id,
        eventDate: row.event_date,
        mileage: row.mileage,
      };
    }
  }

  return latest;
}