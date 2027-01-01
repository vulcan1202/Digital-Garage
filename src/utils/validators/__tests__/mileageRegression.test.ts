import { findLatestMileageRef } from '../mileageRegression';
import type { TimelineMileageEvent } from '../mileageRegression';

const makeRow = (overrides: Partial<TimelineMileageEvent> = {}): TimelineMileageEvent => ({
  event_type: 'refuel',
  event_id: 1,
  event_date: '2026-01-01',
  mileage: 10000,
  ...overrides,
});

describe('findLatestMileageRef（里程倒退檢查）', () => {
  it('空陣列回傳 null', () => {
    expect(findLatestMileageRef([])).toBeNull();
  });

  it('所有列 mileage 皆為 NULL（例：固定支出）時回傳 null', () => {
    const rows = [
      makeRow({ event_type: 'recurring_expense', mileage: null }),
      makeRow({ event_type: 'recurring_expense', mileage: null, event_date: '2026-02-01' }),
    ];
    expect(findLatestMileageRef(rows)).toBeNull();
  });

  it('輸入未排序時仍選出日期最近的一筆', () => {
    const rows = [
      makeRow({ event_id: 1, event_date: '2026-03-15', mileage: 21000 }),
      makeRow({ event_id: 2, event_date: '2026-01-10', mileage: 19500 }),
      makeRow({ event_id: 3, event_date: '2026-02-20', mileage: 20200 }),
    ];
    expect(findLatestMileageRef(rows)).toEqual({
      eventType: 'refuel',
      eventId: 1,
      eventDate: '2026-03-15',
      mileage: 21000,
    });
  });

  it('忽略負數與非有限數的里程', () => {
    const rows = [
      makeRow({ event_id: 1, event_date: '2026-01-01', mileage: -5 }),
      makeRow({ event_id: 2, event_date: '2026-02-01', mileage: NaN }),
      makeRow({ event_id: 3, event_date: '2026-03-01', mileage: 12345 }),
    ];
    expect(findLatestMileageRef(rows)).toMatchObject({ eventId: 3, mileage: 12345 });
  });

  it('里程 0 視為有效（購買初始里程基準）', () => {
    const rows = [
      makeRow({ event_type: 'purchase', event_id: 9, event_date: '2025-06-01', mileage: 0 }),
      makeRow({ event_type: 'refuel', event_id: 10, event_date: '2026-01-01', mileage: 500 }),
    ];
    expect(findLatestMileageRef(rows)).toMatchObject({ eventId: 10, mileage: 500 });
  });

  it('編輯模式排除自身記錄（型別與 ID 需同時符合）', () => {
    const rows = [
      makeRow({ event_type: 'refuel', event_id: 7, event_date: '2026-03-01', mileage: 25000 }),
      makeRow({ event_type: 'refuel', event_id: 8, event_date: '2026-01-01', mileage: 20000 }),
    ];
    const ref = findLatestMileageRef(rows, { excludeEventType: 'refuel', excludeEventId: 7 });
    expect(ref).toMatchObject({ eventId: 8, mileage: 20000 });
  });

  it('排除條件不影響同 ID 的其他事件型別', () => {
    const rows = [
      makeRow({ event_type: 'maintenance', event_id: 7, event_date: '2026-03-01', mileage: 25000 }),
      makeRow({ event_type: 'refuel', event_id: 8, event_date: '2026-01-01', mileage: 20000 }),
    ];
    const ref = findLatestMileageRef(rows, { excludeEventType: 'refuel', excludeEventId: 7 });
    expect(ref).toMatchObject({ eventId: 7, eventType: 'maintenance' });
  });

  it('僅提供單一排除條件時不排除任何列', () => {
    const rows = [makeRow({ event_type: 'refuel', event_id: 7, event_date: '2026-03-01', mileage: 25000 })];
    // 只給 excludeEventId（缺 excludeEventType）→ 型別不比對，不排除
    expect(findLatestMileageRef(rows, { excludeEventId: 7 })).toMatchObject({ eventId: 7 });
    // 只給 excludeEventType（缺 excludeEventId）→ ID 不比對，不排除
    expect(findLatestMileageRef(rows, { excludeEventType: 'refuel' })).toMatchObject({ eventId: 7 });
  });

  it('日期相同時保留輸入順序（先出現者勝出）', () => {
    const rows = [
      makeRow({ event_id: 1, event_date: '2026-03-01', mileage: 25000 }),
      makeRow({ event_id: 2, event_date: '2026-03-01', mileage: 24000 }),
    ];
    expect(findLatestMileageRef(rows)).toMatchObject({ eventId: 1 });
  });
});