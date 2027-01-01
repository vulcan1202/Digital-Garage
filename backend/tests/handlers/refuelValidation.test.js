import { describe, it, expect } from 'vitest';
import { SignJWT } from 'jose';
import { app } from '../../src/index.js';

const TEST_SECRET = 'super-secret-jwt-token-for-testing-only-32bytes';

async function createTestToken(userId = 'user-uuid-123') {
  const secret = new TextEncoder().encode(TEST_SECRET);
  return new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(secret);
}

/** PATCH /api/v1/refuels/:id 數值驗證測試（驗證發生在資料庫存取之前，無需 DB 連線） */
describe('PATCH /api/v1/refuels/:id 數值驗證', () => {
  const patch = async (token, body) =>
    app.request(
      '/api/v1/refuels/1',
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      { SUPABASE_JWT_SECRET: TEST_SECRET }
    );

  it('volume = 0 回傳 400 VALIDATION_ERROR', async () => {
    const token = await createTestToken();
    const res = await patch(token, { volume: 0 });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('VALIDATION_ERROR');
  });

  it('volume 為字串回傳 400 VALIDATION_ERROR', async () => {
    const token = await createTestToken();
    const res = await patch(token, { volume: '35.5' });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('VALIDATION_ERROR');
  });

  it('total_cost 為負數回傳 400 VALIDATION_ERROR', async () => {
    const token = await createTestToken();
    const res = await patch(token, { total_cost: -1 });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('VALIDATION_ERROR');
  });

  it('mileage 為負數回傳 400 VALIDATION_ERROR', async () => {
    const token = await createTestToken();
    const res = await patch(token, { mileage: -5 });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('VALIDATION_ERROR');
  });

  it('price_per_unit 為字串回傳 400 VALIDATION_ERROR', async () => {
    const token = await createTestToken();
    const res = await patch(token, { price_per_unit: 'abc' });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('VALIDATION_ERROR');
  });

  it('price_per_unit = null 不觸發該驗證（錯誤來自其他無效欄位）', async () => {
    const token = await createTestToken();
    const res = await patch(token, { price_per_unit: null, volume: -5 });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('VALIDATION_ERROR');
    expect(json.message).toContain('volume');
  });

  it('僅提供合法欄位時不触发輸入驗證（進入資料庫層）', async () => {
    const token = await createTestToken();
    const res = await patch(token, { volume: 35.5, total_cost: 1260, price_per_unit: null });
    // 無 DB 連線時預期為資料庫錯誤（500），而非輸入驗證 400
    expect(res.status).not.toBe(400);
  });
});