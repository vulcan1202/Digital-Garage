import type { ConfigContext, ExpoConfig } from 'expo/config';
import appVersion from './app.version.json';

/**
 * Expo 動態組態：版本單一來源為根目錄 app.version.json。
 * app.json 僅作為靜態基準（保留不刪），以下欄位由本檔案覆寫：
 * - version：取 app.version.json（0.26.12.1）
 * - android.versionCode：取 app.version.json（整數递增）
 * - ios.version / ios.buildNumber：0.26.12.1 → 0.26.12 + buildNumber "1"
 * - userInterfaceStyle：automatic（主題預設跟隨系統，app 層另有 ThemeContext 控制）
 */
const versionParts = appVersion.version.split('.');
const iosVersion = versionParts.slice(0, -1).join('.');
const iosBuildNumber = versionParts[versionParts.length - 1];

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  version: appVersion.version,
  userInterfaceStyle: 'automatic',
  android: {
    ...config.android,
    versionCode: appVersion.versionCode,
  },
  ios: {
    ...config.ios,
    version: iosVersion,
    buildNumber: iosBuildNumber,
  },
} as ExpoConfig);