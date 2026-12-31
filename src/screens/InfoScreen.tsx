import React, { useCallback, useEffect } from 'react';
import {
  Alert,
  BackHandler,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { ThemeSwitch } from '../components/common/ThemeSwitch';
import { LanguageSwitcher } from '../components/common/LanguageSwitcher';
import { syncQueue } from '../services/syncQueue';
import { APP_VERSION, APP_VERSION_CODE, APP_CHANNEL } from '../config/version';

interface InfoScreenProps {
  onBack: () => void;
  onSignOut: () => void;
}

/**
 * 資訊區卡片（淺色白卡／深色 garage-card，主題感知）
 */
const InfoSectionCard: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <View className="bg-white dark:bg-garage-card rounded-2xl border border-black/[0.06] dark:border-white/[0.08] p-4 mb-4">
    <Text className="text-[12px] font-mono font-bold tracking-[0.2em] uppercase text-metal-500 dark:text-metal-400 mb-3">
      {title}
    </Text>
    {children}
  </View>
);

/**
 * 資訊列（左標籤／右值）
 */
const InfoRow: React.FC<{ label: string; value: string; valueClassName?: string }> = ({
  label,
  value,
  valueClassName,
}) => (
  <View className="flex-row items-center justify-between py-2">
    <Text className="text-[14px] text-metal-600 dark:text-metal-400">{label}</Text>
    <Text
      className={`text-[14px] font-semibold ${valueClassName ?? 'text-metal-900 dark:text-white'}`}
      numberOfLines={1}
    >
      {value}
    </Text>
  </View>
);

/**
 * 資訊頁（MVP）：帳號、外觀（黑／白／系統）、語系、關於（版本單一來源）、登出
 * - 淺色底 #F5F4F1 + 白卡；深色底 garage-bg + garage-card
 * - 硬體返回鍵與 Header 返回鈕皆回到駕駛座艙
 */
export const InfoScreen: React.FC<InfoScreenProps> = ({ onBack, onSignOut }) => {
  const { t } = useTranslation();
  const { user, isLoading } = useAuth();
  const { resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const insets = useSafeAreaInsets();

  // 硬體返回鍵 → 返回駕駛座艙（攔截系統返回，避免退出 App）
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);

  // 登出防呆：永遠二次確認；syncQueue 有待同步／失敗項目時訊息含筆數
  const handleSignOutPress = useCallback(() => {
    const pendingCount = syncQueue.getQueue().length + syncQueue.getFailedMutations().length;
    const message =
      pendingCount > 0
        ? t('info.signOutConfirmWithPending', { count: pendingCount })
        : t('info.signOutConfirm');

    Alert.alert(t('info.signOutTitle'), message, [
      { text: t('common.actions.cancel'), style: 'cancel' },
      { text: t('info.signOut'), style: 'destructive', onPress: onSignOut },
    ]);
  }, [t, onSignOut]);

  const accountStatus = isLoading
    ? t('info.account.verifying')
    : user
      ? t('info.account.signedIn')
      : t('info.account.signedOut');

  return (
    // 狀態列圖示颜色跟隨主題（淺色→深色圖示）：外殼 SafeAreaView 的頂部邊條是深色，
    // 因此用負 margin 將本畫面底色延伸到狀態列區域，確保圖示與實際背景一致。
    // paddingTop 補回 inset，兩種主題下內容位置完全相同。
    <View
      className="flex-1 bg-[#F5F4F1] dark:bg-garage-bg"
      style={{ marginTop: -insets.top, paddingTop: insets.top }}
    >
      {/* Header：返回鈕（44x44dp、主題感知）+ 標題 */}
      <View className="pt-14 px-5 pb-4 flex-row items-center justify-between border-b border-black/[0.06] dark:border-white/[0.06]">
        <View className="flex-row items-center">
          <TouchableOpacity
            onPress={onBack}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={t('info.back')}
            accessibilityHint={t('info.backHint')}
            className={`h-[44px] w-[44px] rounded-full items-center justify-center mr-3 border ${
              isDark ? 'bg-white/[0.06] border-white/10' : 'bg-black/[0.05] border-black/10'
            }`}
          >
            <Ionicons name="chevron-back" size={22} color={isDark ? '#ffffff' : '#18181b'} />
          </TouchableOpacity>
          <View>
            <Text className="text-[10px] font-mono tracking-[0.2em] text-racing-orange uppercase font-bold">
              {t('info.subtitle')}
            </Text>
            <Text className="text-xl font-bold tracking-tight text-metal-900 dark:text-white">
              {t('info.title')}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        {/* 帳號區 */}
        <InfoSectionCard title={t('info.account.title')}>
          <InfoRow label={t('info.account.email')} value={user?.email ?? t('info.account.notAvailable')} />
          <InfoRow label={t('info.account.status')} value={accountStatus} />
        </InfoSectionCard>

        {/* 外觀區：黑／白／系統三態切換 */}
        <InfoSectionCard title={t('info.appearance.title')}>
          <ThemeSwitch />
          <Text className="text-[12px] mt-3 text-metal-500 dark:text-metal-500">
            {t('info.appearance.hint')}
          </Text>
        </InfoSectionCard>

        {/* 語系區 */}
        <InfoSectionCard title={t('info.language.title')}>
          <LanguageSwitcher />
        </InfoSectionCard>

        {/* 關於區：版本單一來源（app.version.json） */}
        <InfoSectionCard title={t('info.about.title')}>
          <InfoRow label={t('info.about.version')} value={APP_VERSION} />
          <InfoRow label={t('info.about.versionCode')} value={String(APP_VERSION_CODE)} />
          <View className="flex-row items-center justify-between py-2">
            <Text className="text-[14px] text-metal-600 dark:text-metal-400">
              {t('info.about.channel')}
            </Text>
            <View className="bg-racing-orange/15 border border-racing-orange/30 rounded-full px-2.5 py-1">
              <Text className="text-[12px] font-mono font-bold text-racing-orange uppercase">
                {APP_CHANNEL}
              </Text>
            </View>
          </View>
        </InfoSectionCard>

        {/* 登出鈕（永遠二次確認） */}
        <TouchableOpacity
          onPress={handleSignOutPress}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={t('info.signOut')}
          className="min-h-[44px] rounded-2xl items-center justify-center flex-row bg-racing-red/10 border border-racing-red/30"
        >
          <Ionicons name="log-out-outline" size={16} color="#ef4444" />
          <Text className="text-[14px] font-bold text-racing-red ml-2">{t('info.signOut')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};