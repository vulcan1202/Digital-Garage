import { describe, it, expect } from 'vitest';
import { SignJWT } from 'jose';
import { app } from '../src/index.js';

const TEST_SECRET = 'super-secret-jwt-token-for-testing-only-32bytes';

async function createTestToken(userId = 'user-uuid-123') {
  const secret = new TextEncoder().encode(TEST_SECRET);
  return new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(secret);
}

describe('Digital Garage Cloudflare Worker API', () => {
  it('HEAD /api/v1/health returns 204 No Content', async () => {
    const res = await app.request('/api/v1/health', { method: 'HEAD' }, {});
    expect(res.status).toBe(204);
  });

  it('GET /api/v1/health returns 200 with status ok', async () => {
    const res = await app.request('/api/v1/health', { method: 'GET' }, {});
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.status).toBe('ok');
    expect(json.data.database).toBe('disconnected');
    expect(json.data.timestamp).toBeTypeOf('string');
  });

  it('GET /api/v1/vehicles without Authorization returns 401', async () => {
    const res = await app.request('/api/v1/vehicles', { method: 'GET' }, {});
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('AUTH_REQUIRED');
  });

  it('GET /api/v1/vehicles/abc with valid HS256 JWT returns 400 BAD_REQUEST', async () => {
    const token = await createTestToken();
    const res = await app.request(
      '/api/v1/vehicles/abc',
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      },
      { SUPABASE_JWT_SECRET: TEST_SECRET }
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('VALIDATION_ERROR');
  });

  it('GET /api/v1/fuel-prices without Authorization returns 401', async () => {
    const res = await app.request('/api/v1/fuel-prices', { method: 'GET' }, {});
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('AUTH_REQUIRED');
  });

  it('GET /api/v1/fuel-prices?date=非法格式 with valid JWT returns 400 VALIDATION_ERROR', async () => {
    const token = await createTestToken();
    const res = await app.request(
      '/api/v1/fuel-prices?date=2026-13-99',
      { method: 'GET', headers: { Authorization: `Bearer ${token}` } },
      { SUPABASE_JWT_SECRET: TEST_SECRET }
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('VALIDATION_ERROR');
  });

  it('GET /api/v1/fuel-prices?date=未來日期 with valid JWT returns 400 VALIDATION_ERROR', async () => {
    const token = await createTestToken();
    const res = await app.request(
      '/api/v1/fuel-prices?date=2999-01-01',
      { method: 'GET', headers: { Authorization: `Bearer ${token}` } },
      { SUPABASE_JWT_SECRET: TEST_SECRET }
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('VALIDATION_ERROR');
  });
});
