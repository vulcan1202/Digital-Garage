import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// 工作區根目錄的真實 schema 檔（所有欄位名稱的 source of truth）
const SCHEMA_URL = new URL('../../../數位車庫 (Digital Garage).sql', import.meta.url);

export const TEST_USER_ID = 'aaaaaaaa-1111-4111-8111-bbbbbbbbbbbb';
export const OTHER_USER_ID = 'cccccccc-2222-4222-8222-dddddddddddd';

// Supabase 環境補樁：auth schema、authenticated 角色與 auth.uid()，
// 讓 schema 檔中的 RLS policy 能在測試資料庫中建立（superuser 不受 RLS 約束）
const AUTH_STUBS = [
  'CREATE SCHEMA IF NOT EXISTS auth;',
  'CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY);',
  "CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS 'SELECT null::uuid';",
  'CREATE ROLE authenticated;',
].join('\n');

// 模擬 pool.js 的 numeric (OID 1700) 解析器：
// PGlite 與生產環境的 pg 預設都將 numeric 回傳為字串，pool.js 以 setTypeParser 轉為 number。
// 此處依 fields.dataTypeID 轉換，讓測試結果與生產環境一致。
function applyNumericParser(result) {
  if (!result || !Array.isArray(result.fields) || !Array.isArray(result.rows)) {
    return result;
  }
  const numericNames = result.fields
    .filter((f) => f.dataTypeID === 1700)
    .map((f) => f.name);
  if (numericNames.length > 0) {
    for (const row of result.rows) {
      for (const name of numericNames) {
        const val = row[name];
        if (val !== null && val !== undefined) {
          row[name] = parseFloat(val);
        }
      }
    }
  }
  return result;
}

/**
 * 建立記憶體 PostgreSQL（PGlite）測試資料庫：
 * 直接執行工作區根目錄的真實 SQL schema（排除 Supabase Storage 段），
 * 回傳可直接傳給各 repository 的 pg 相容 Pool 介面。
 */
export async function createTestDb() {
  const db = new PGlite();
  const rawSchema = readFileSync(fileURLToPath(SCHEMA_URL), 'utf8');
  const schema = rawSchema.split('-- 7.')[0];
  await db.exec(`${AUTH_STUBS}\n${schema}`);
  await db.query('INSERT INTO auth.users (id) VALUES ($1);', [TEST_USER_ID]);
  await db.query('INSERT INTO auth.users (id) VALUES ($1);', [OTHER_USER_ID]);

  const pool = {
    async query(sql, params) {
      return applyNumericParser(await db.query(sql, params));
    },
    async connect() {
      return {
        async query(sql, params) {
          return applyNumericParser(await db.query(sql, params));
        },
        release() {},
      };
    },
    async end() {
      await db.close();
    },
  };

  return { db, pool };
}

/** 插入一台測試車輛並回傳其 id */
export async function insertVehicle(pool, userId, overrides = {}) {
  const res = await pool.query(
    `INSERT INTO "Vehicles" (
       user_id, brand, model, vehicle_type, year,
       manufacture_date, registration_date, purchase_date, purchase_price,
       fuel_type, engine_displacement_cc, license_plate,
       initial_mileage, current_mileage
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     RETURNING id;`,
    [
      userId,
      overrides.brand ?? 'Toyota',
      overrides.model ?? 'Corolla Altis',
      overrides.vehicle_type ?? 'car',
      overrides.year ?? 2020,
      overrides.manufacture_date ?? null,
      overrides.registration_date ?? null,
      overrides.purchase_date ?? null,
      overrides.purchase_price ?? null,
      overrides.fuel_type ?? null,
      overrides.engine_displacement_cc ?? null,
      overrides.license_plate ?? null,
      overrides.initial_mileage ?? 0,
      overrides.current_mileage ?? 0,
    ]
  );
  return res.rows[0].id;
}

/** 將 YYYY-MM-DD 日期字串（UTC）平移 N 天 */
export function shiftDate(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}