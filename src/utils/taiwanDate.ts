/**
 * 取得台灣時區 (UTC+8) 當日日期字串 YYYY-MM-DD
 * 與後端 handleError.js getTaiwanToday() 演算法一致，避免裝置時區與 UTC 位移造成跨日誤差
 */
export function getTaiwanTodayString(now: Date = new Date()): string {
  return new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
