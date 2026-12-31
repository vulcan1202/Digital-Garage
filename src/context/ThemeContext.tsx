import React, { createContext, useState, useEffect, useRef, useMemo } from 'react';
import * as SecureStore from 'expo-secure-store';
import { useColorScheme } from 'nativewind';
import { CACHE_KEYS } from '../lib/cacheStorage';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface ThemeContextType {
  theme: ThemePreference;
  isHydrated: boolean;
  setTheme: (theme: ThemePreference) => Promise<void>;
  /** 實際生效的色彩方案（app 層 fallback：系統未解析時視為 dark） */
  resolvedScheme: 'light' | 'dark';
}

export const ThemeContext = createContext<ThemeContextType | null>(null);

function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { colorScheme, setColorScheme } = useColorScheme();
  const [theme, setThemeState] = useState<ThemePreference>('system');
  const [isHydrated, setIsHydrated] = useState<boolean>(false);

  // 競態條件保護：維護遞增版本號
  const themeChangeVersionRef = useRef(0);

  // 開機水合 (Hydration)
  useEffect(() => {
    let isMounted = true;

    async function hydrateThemePreference() {
      let resolvedTheme: ThemePreference = 'system';

      try {
        const storedTheme = await SecureStore.getItemAsync(CACHE_KEYS.USER_THEME);
        if (isThemePreference(storedTheme)) {
          resolvedTheme = storedTheme;
        }
      } catch (err) {
        console.warn('[ThemeProvider] Failed to read stored theme, fallback to system', err);
      }

      if (isMounted) {
        setThemeState(resolvedTheme);
        // 將偏好套用到 nativewind 外觀層（'system' 會清除手動 override、跟隨系統）
        try {
          setColorScheme(resolvedTheme);
        } catch (err) {
          console.warn('[ThemeProvider] Failed to apply color scheme during hydration', err);
        }
        setIsHydrated(true);
      }
    }

    hydrateThemePreference();

    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setTheme = async (next: ThemePreference) => {
    if (!isThemePreference(next)) return;

    const version = ++themeChangeVersionRef.current;
    // 樂觀更新狀態
    setThemeState(next);

    try {
      setColorScheme(next);
    } catch (err) {
      console.warn('[ThemeProvider] Failed to apply color scheme', err);
    }

    try {
      await SecureStore.setItemAsync(CACHE_KEYS.USER_THEME, next);
    } catch (err) {
      console.warn('[ThemeProvider] Failed to persist user theme preference', err);
      // 依 Guardrail: 寫入失敗維持 UI 狀態，不回滾
    }
  };

  // App 層 fallback：系統色彩方案未解析時視為 dark（與現有 Dark-Metal UI 一致）
  const resolvedScheme: 'light' | 'dark' = colorScheme ?? 'dark';

  const contextValue = useMemo<ThemeContextType>(
    () => ({
      theme,
      isHydrated,
      setTheme,
      resolvedScheme,
    }),
    [theme, isHydrated, resolvedScheme]
  );

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
};