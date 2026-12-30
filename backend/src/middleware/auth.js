import { createRemoteJWKSet, jwtVerify } from 'jose';
import { jsonError } from '../utils/response.js';

const jwksCache = new Map();

function getJWKS(jwksUrl) {
  if (!jwksCache.has(jwksUrl)) {
    jwksCache.set(jwksUrl, createRemoteJWKSet(new URL(jwksUrl)));
  }
  return jwksCache.get(jwksUrl);
}

/**
 * JWT 鑑權中介層 (支援 Supabase JWKS ES256/RS256 與 HS256 Secret)
 * @returns {import('hono').MiddlewareHandler}
 */
export function authMiddleware() {
  return async (c, next) => {
    const authHeader = c.req.header('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return jsonError(c, 401, 'AUTH_REQUIRED', '缺少或無效的 Authorization Bearer Token');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return jsonError(c, 401, 'AUTH_REQUIRED', 'Token 不可為空');
    }

    const supabaseUrl = (c.env.SUPABASE_URL || 'https://hjuoactikekprjplrfgx.supabase.co').replace(/\/+$/, '');
    const jwksUrl = c.env.SUPABASE_JWKS_URL || `${supabaseUrl}/auth/v1/.well-known/jwks.json`;
    const jwtSecret = c.env.SUPABASE_JWT_SECRET;

    let payload = null;

    // 1. 優先嘗試使用 JWKS (ES256 / RS256)
    try {
      const JWKS = getJWKS(jwksUrl);
      const verified = await jwtVerify(token, JWKS);
      payload = verified.payload;
    } catch {
      // 2. 若有設定 SUPABASE_JWT_SECRET，嘗試 HS256 驗證
      if (jwtSecret) {
        try {
          const secretKey = new TextEncoder().encode(jwtSecret);
          const verified = await jwtVerify(token, secretKey, { algorithms: ['HS256'] });
          payload = verified.payload;
        } catch {
          return jsonError(c, 401, 'AUTH_REQUIRED', 'Token 驗證失敗或已過期');
        }
      } else {
        return jsonError(c, 401, 'AUTH_REQUIRED', 'Token 驗證失敗或已過期');
      }
    }

    const userId = payload?.sub;
    if (!userId || typeof userId !== 'string') {
      return jsonError(c, 401, 'AUTH_REQUIRED', 'Token 缺少有效的 sub (user_id)');
    }

    c.set('userId', userId);
    await next();
  };
}
