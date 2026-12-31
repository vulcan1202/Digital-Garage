import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../hooks/useTheme';
import type { ThemePreference } from '../../context/ThemeContext';

interface ThemeOption {
  value: ThemePreference;
  icon: 'moon' | 'sunny-outline' | 'phone-portrait-outline';
  labelKey: 'info.appearance.dark' | 'info.appearance.light' | 'info.appearance.system';
  hintKey: 'info.appearance.hintDark' | 'info.appearance.hintLight' | 'info.appearance.hintSystem';
}

const THEME_OPTIONS: readonly ThemeOption[] = [
  {
    value: 'dark',
    icon: 'moon',
    labelKey: 'info.appearance.dark',
    hintKey: 'info.appearance.hintDark',
  },
  {
    value: 'light',
    icon: 'sunny-outline',
    labelKey: 'info.appearance.light',
    hintKey: 'info.appearance.hintLight',
  },
  {
    value: 'system',
    icon: 'phone-portrait-outline',
    labelKey: 'info.appearance.system',
    hintKey: 'info.appearance.hintSystem',
  },
];

/**
 * 黑／白／系統 三態外觀切換器
 * - 選取態以 racing-orange 高亮，未選取態依 resolvedScheme 適配淺／深色文字
 * - 每個選項 min 44x44dp（px 任意值規避 NativeWind rem=14dp 縮水），文字 ≥12px
 */
export const ThemeSwitch: React.FC = () => {
  const { t } = useTranslation();
  const { theme, setTheme, resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';

  return (
    <View className="flex-row rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-white dark:bg-garage-elevated">
      {THEME_OPTIONS.map((option, index) => {
        const isSelected = theme === option.value;
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              void setTheme(option.value);
            }}
            android_ripple={null}
            accessibilityRole="button"
            accessibilityLabel={t(option.labelKey)}
            accessibilityHint={t(option.hintKey)}
            accessibilityState={{ selected: isSelected }}
            className={[
              'flex-1 min-w-[44px] min-h-[44px] items-center justify-center flex-row',
              index > 0 ? 'border-l border-black/10 dark:border-white/10' : '',
              isSelected ? 'bg-racing-orange' : '',
            ].join(' ')}
          >
            <Ionicons
              name={option.icon}
              size={16}
              color={isSelected ? '#ffffff' : isDark ? '#a1a1aa' : '#52525b'}
            />
            <Text
              className={[
                'ml-1.5 text-[13px] font-semibold',
                isSelected ? 'text-white' : isDark ? 'text-metal-400' : 'text-metal-600',
              ].join(' ')}
            >
              {t(option.labelKey)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};