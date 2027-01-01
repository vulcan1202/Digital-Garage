import { useEffect, useState } from 'react';
import { timelineService } from '../services/timelineService';
import type { VehicleTimelineRow } from '../types/database';

/** 里程倒退檢查一次抓取的時間軸事件數（後端依 limit 分頁，單次即可涵蓋近期記錄） */
export const TIMELINE_SCAN_LIMIT = 100;

/**
 * Modal 開啟時單次抓取車輛時間軸（後端依 event_date DESC 排序），
 * 供保存時的里程倒退檢查使用。
 * 抓取失敗或 vehicleId 無效 → 空陣列（倒退檢查降級為不阻擋；既有里程必填檢查仍生效）。
 */
export function useTimelineMileageScan(
  vehicleId: number | undefined,
  visible: boolean
): VehicleTimelineRow[] {
  const [rows, setRows] = useState<VehicleTimelineRow[]>([]);

  useEffect(() => {
    if (!visible || typeof vehicleId !== 'number' || vehicleId <= 0) return;
    let cancelled = false;
    setRows([]);
    timelineService
      .getVehicleTimeline({ vehicleId, limit: TIMELINE_SCAN_LIMIT })
      .then((data) => {
        if (!cancelled) setRows(data);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicleId, visible]);

  return rows;
}