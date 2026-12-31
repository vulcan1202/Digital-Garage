/**
 * 版本單一來源一致性測試（B1）。
 * 權威來源：根目錄 app.version.json。以下檔案必須與其保持一致：
 * - app.config.ts（Expo 動態組態輸出）
 * - package.json（npm 版本格式 0.26.12-1）
 * - android/app/build.gradle（原生 versionCode / versionName）
 * - src/config/version.ts（執行期輸出）
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import appConfig from '../app.config';
import type { ConfigContext } from 'expo/config';
import appVersion from '../app.version.json';
import appJson from '../app.json';
import pkgJson from '../package.json';
import { APP_VERSION, APP_CHANNEL, APP_VERSION_CODE } from '../src/config/version';

const projectRoot = resolve(__dirname, '..');
const gradlePath = resolve(projectRoot, 'android', 'app', 'build.gradle');

function makeContext(config: any): ConfigContext {
  return {
    projectRoot,
    staticConfigPath: resolve(projectRoot, 'app.json'),
    packageJsonPath: resolve(projectRoot, 'package.json'),
    config,
  };
}

describe('Version single-source consistency (app.version.json)', () => {
  const versionParts = appVersion.version.split('.');
  const expectedIosVersion = versionParts.slice(0, -1).join('.');
  const expectedIosBuildNumber = versionParts[versionParts.length - 1];
  const expectedNpmVersion = `${expectedIosVersion}-${expectedIosBuildNumber}`;

  it('app.version.json 格式正確', () => {
    expect(appVersion.version).toMatch(/^\d+\.\d+\.\d+\.\d+$/);
    expect(Number.isInteger(appVersion.versionCode)).toBe(true);
    expect(appVersion.versionCode).toBeGreaterThan(0);
    expect(['test', 'production']).toContain(appVersion.channel);
  });

  it('app.config.ts 以 app.version.json 覆寫版本欄位，不依賴 app.json 靜態基準', () => {
    // 基準-config 注入假版本號，證明輸出完全來自 app.version.json
    const poisoned = appConfig(
      makeContext({
        ...appJson.expo,
        version: '0.0.0',
        android: { ...appJson.expo.android, versionCode: 0 },
      })
    );
    expect(poisoned.version).toBe(appVersion.version);
    expect(poisoned.android?.versionCode).toBe(appVersion.versionCode);

    // 真實基準：其他欄位仍继承 app.json
    const real = appConfig(makeContext(appJson.expo));
    expect(real.name).toBe(appJson.expo.name);
    expect(real.userInterfaceStyle).toBe('automatic');
    expect(real.ios?.version).toBe(expectedIosVersion);
    expect(real.ios?.buildNumber).toBe(expectedIosBuildNumber);
  });

  it('package.json version 與 app.version.json 一致（npm 格式）', () => {
    expect(pkgJson.version).toBe(expectedNpmVersion);
  });

  it('android/app/build.gradle 與 app.version.json 一致', () => {
    const gradle = readFileSync(gradlePath, 'utf8');
    expect(gradle).toMatch(new RegExp(`versionCode\\s+${appVersion.versionCode}\\b`));
    expect(gradle).toContain(`versionName "${expectedNpmVersion}"`);
  });

  it('src/config/version.ts 執行期輸出與 app.version.json 一致', () => {
    expect(APP_VERSION).toBe(appVersion.version);
    expect(APP_CHANNEL).toBe(appVersion.channel);
    expect(APP_VERSION_CODE).toBe(appVersion.versionCode);
  });
});