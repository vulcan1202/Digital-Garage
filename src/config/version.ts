import appVersion from '../../app.version.json';

/**
 * 版本單一來源（Single Source of Truth）。
 * 权威版本來源為根目錄 app.version.json；本模組供 app 執行期讀取。
 * 關聯檔案：app.config.ts（Expo 組態）、package.json、android/app/build.gradle。
 */
export const APP_VERSION: string = appVersion.version;
export const APP_CHANNEL: string = appVersion.channel;
export const APP_VERSION_CODE: number = appVersion.versionCode;