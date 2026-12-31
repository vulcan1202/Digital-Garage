import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { requestId } from 'hono/request-id';
import { withPool } from './db/pool.js';
import { authMiddleware } from './middleware/auth.js';
import { jsonSuccess, jsonError, noContent } from './utils/response.js';
import { createVehicleRoutes } from './handlers/vehicleHandler.js';
import { refuelHandler, createRefuelRoutes } from './handlers/refuelHandler.js';
import { maintenanceHandler, createMaintenanceRoutes } from './handlers/maintenanceHandler.js';
import { reminderHandler, createReminderRoutes } from './handlers/reminderHandler.js';
import { modificationHandler, createModificationRoutes } from './handlers/modificationHandler.js';
import { recurringExpenseHandler, createRecurringExpenseRoutes } from './handlers/recurringExpenseHandler.js';
import { timelineHandler } from './handlers/timelineHandler.js';
import { analyticsHandler } from './handlers/analyticsHandler.js';
import { fuelPriceHandler } from './handlers/fuelPriceHandler.js';
import { refreshPrices } from './services/fuelPriceService.js';

export function createApp() {
  const app = new Hono();

  // 全域中介層
  app.use('*', requestId());
  app.use(
    '*',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Accept', 'Authorization', 'Content-Type', 'X-CSRF-Token', 'X-Request-ID'],
      exposeHeaders: ['Link', 'X-Request-ID'],
      maxAge: 300,
    })
  );

  // 全域未預期錯誤攔截
  app.onError((err, c) => {
    console.error('[UNHANDLED_ERROR]', err);
    return jsonError(c, 500, 'UNKNOWN', '伺服器發生未預期錯誤');
  });

  const api = new Hono();

  // 健康檢查 (免認證)
  api.get('/health', async (c) => {
    if (c.req.method === 'HEAD') {
      return noContent(c);
    }
    let dbStatus = 'disconnected';
    try {
      await withPool(c.env, async (pool) => {
        await pool.query('SELECT 1;');
        dbStatus = 'connected';
      });
    } catch {
      dbStatus = 'disconnected';
    }
    return jsonSuccess(c, 200, {
      status: 'ok',
      database: dbStatus,
      timestamp: new Date().toISOString(),
    });
  });

  // 受保護業務 API (強制 JWT 鑑權)
  const protectedApi = new Hono();
  protectedApi.use('*', authMiddleware());

  // 車輛與其子資源
  const vehicles = createVehicleRoutes();
  vehicles.get('/:vehicleId/refuels', refuelHandler.list);
  vehicles.post('/:vehicleId/refuels', refuelHandler.create);

  vehicles.get('/:vehicleId/maintenance', maintenanceHandler.list);
  vehicles.post('/:vehicleId/maintenance', maintenanceHandler.create);

  vehicles.get('/:vehicleId/reminders', reminderHandler.list);
  vehicles.post('/:vehicleId/reminders', reminderHandler.create);

  vehicles.get('/:vehicleId/modifications', modificationHandler.list);
  vehicles.post('/:vehicleId/modifications', modificationHandler.create);

  vehicles.get('/:vehicleId/timeline', timelineHandler.getTimeline);
  vehicles.get('/:vehicleId/analytics/cost', analyticsHandler.getCostAnalytics);

  vehicles.get('/:vehicleId/recurring-expenses', recurringExpenseHandler.list);
  vehicles.post('/:vehicleId/recurring-expenses', recurringExpenseHandler.create);
  vehicles.get('/:vehicleId/recurring-expenses/status', recurringExpenseHandler.getLatestStatus);

  protectedApi.route('/vehicles', vehicles);
  protectedApi.route('/recurring-expenses', createRecurringExpenseRoutes());
  protectedApi.route('/refuels', createRefuelRoutes());
  protectedApi.route('/maintenance', createMaintenanceRoutes());
  protectedApi.route('/reminders', createReminderRoutes());
  protectedApi.route('/modifications', createModificationRoutes());
  protectedApi.get('/fuel-prices', fuelPriceHandler.getPrices);

  api.route('/', protectedApi);
  app.route('/api/v1', api);

  return app;
}

const app = createApp();
export { app };

/**
 * Cloudflare Cron Trigger：每週一凌晨預熱中油牌價並累積歷史快照
 */
async function scheduled(controller, env) {
  try {
    const result = await withPool(env, (pool) => refreshPrices(pool));
    console.log('[CRON] 中油牌價刷新結果', result);
  } catch (err) {
    console.error('[CRON] 中油牌價刷新失敗', err);
  }
}

export default { fetch: app.fetch, scheduled };
