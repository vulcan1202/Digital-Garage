import React, { useState, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../hooks/useTheme';
import { ModificationSettingSetRow, ModificationSettingRow } from '../../types/database';
import { compareSettingSets, DiffStatus } from '../../utils/calculators/settingComparator';

interface CompareSettingSetsModalProps {
  visible: boolean;
  settingSets: Array<ModificationSettingSetRow & { settings: ModificationSettingRow[] }>;
  initialSetAId?: number;
  initialSetBId?: number;
  onClose: () => void;
}

export const CompareSettingSetsModal: React.FC<CompareSettingSetsModalProps> = ({
  visible,
  settingSets,
  initialSetAId,
  initialSetBId,
  onClose,
}) => {
  const { t } = useTranslation();
  const { resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';

  // 預設 A: initialSetAId 或第 1 組；預設 B: initialSetBId 或第 2 組
  const defaultA = initialSetAId || (settingSets.length > 0 ? settingSets[0].id : 0);
  const defaultB = initialSetBId || (settingSets.length > 1 ? settingSets[1].id : defaultA);

  const [selectedAId, setSelectedAId] = useState<number>(defaultA);
  const [selectedBId, setSelectedBId] = useState<number>(defaultB);

  // 同步外部 initial 傳入
  React.useEffect(() => {
    if (visible && settingSets.length > 0) {
      if (initialSetAId && settingSets.some((s) => s.id === initialSetAId)) {
        setSelectedAId(initialSetAId);
      } else {
        setSelectedAId(settingSets[0].id);
      }

      if (initialSetBId && settingSets.some((s) => s.id === initialSetBId)) {
        setSelectedBId(initialSetBId);
      } else if (settingSets.length > 1) {
        setSelectedBId(settingSets[1].id);
      } else {
        setSelectedBId(settingSets[0].id);
      }
    }
  }, [visible, initialSetAId, initialSetBId, settingSets]);

  const setA = useMemo(() => settingSets.find((s) => s.id === selectedAId) || null, [settingSets, selectedAId]);
  const setB = useMemo(() => settingSets.find((s) => s.id === selectedBId) || null, [settingSets, selectedBId]);

  const compareResult = useMemo(() => {
    return compareSettingSets(setA?.settings || [], setB?.settings || []);
  }, [setA, setB]);

  const getBadgeStyle = (status: DiffStatus) => {
    switch (status) {
      case 'UNCHANGED':
        return {
          bg: 'bg-metal-200 dark:bg-garage-elevated/80',
          border: 'border-paper-border dark:border-garage-border',
          text: 'text-metal-600 dark:text-ink-muted',
          label: t('modifications.compareModal.unchanged'),
        };
      case 'CHANGED':
        return {
          bg: 'bg-racing-orange/15',
          border: 'border-racing-orange/40',
          text: 'text-racing-orange',
          label: t('modifications.compareModal.changedTag'),
        };
      case 'ADDED':
        return {
          bg: 'bg-racing-green/15',
          border: 'border-racing-green/40',
          text: 'text-racing-green',
          label: t('modifications.compareModal.addedTag'),
        };
      case 'REMOVED':
        return {
          bg: 'bg-racing-red/15',
          border: 'border-racing-red/40',
          text: 'text-racing-red',
          label: t('modifications.compareModal.removedTag'),
        };
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View className="flex-1 bg-black/85 justify-end">
        <View className="bg-paper-card dark:bg-garage-card rounded-t-3xl border-t border-paper-border dark:border-garage-border p-5 max-h-[92%]">
          {/* Header */}
          <View className="flex-row items-center justify-between pb-3.5 border-b border-paper-border dark:border-garage-border">
            <View>
              <Text className="text-[10px] font-mono tracking-[0.2em] text-racing-blue uppercase font-bold">
                TELEMETRY COMPARATOR
              </Text>
              <Text className="text-xl font-bold text-metal-900 dark:text-ink-primary tracking-tight mt-0.5">
                {t('modifications.compareModal.title')}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              className="w-8 h-8 rounded-full bg-black/[0.05] dark:bg-white/10 items-center justify-center"
            >
              <Ionicons name="close" size={18} color={isDark ? '#fff' : '#18181b'} />
            </TouchableOpacity>
          </View>

          {/* 版本選擇列 (A 基準 vs B 對象) */}
          <View className="mt-3.5 bg-metal-100 dark:bg-garage-card/80 p-3 rounded-2xl border border-paper-border dark:border-garage-border">
            <View className="flex-row items-center justify-between gap-2">
              {/* Version A 選擇 */}
              <View className="flex-1">
                <Text className="text-[10px] font-mono text-metal-600 dark:text-ink-muted mb-1 uppercase font-bold">
                  {t('modifications.compareModal.baseline')}
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {settingSets.map((s) => {
                    const isSelected = s.id === selectedAId;
                    return (
                      <TouchableOpacity
                        key={s.id}
                        onPress={() => setSelectedAId(s.id)}
                        className={`px-2.5 py-1.5 rounded-lg border ${
                          isSelected
                            ? 'bg-racing-blue/20 border-racing-blue'
                            : 'bg-metal-100 border-paper-border dark:bg-black/40 dark:border-garage-border'
                        }`}
                      >
                        <Text
                          className={`text-xs font-mono font-bold ${
                            isSelected ? 'text-racing-blue' : 'text-metal-700 dark:text-ink-secondary'
                          }`}
                          numberOfLines={1}
                        >
                          {s.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              <View className="pt-3">
                <Ionicons name="swap-horizontal" size={18} color="#71717a" />
              </View>

              {/* Version B 選擇 */}
              <View className="flex-1">
                <Text className="text-[10px] font-mono text-metal-600 dark:text-ink-muted mb-1 uppercase font-bold">
                  {t('modifications.compareModal.comparison')}
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {settingSets.map((s) => {
                    const isSelected = s.id === selectedBId;
                    return (
                      <TouchableOpacity
                        key={s.id}
                        onPress={() => setSelectedBId(s.id)}
                        className={`px-2.5 py-1.5 rounded-lg border ${
                          isSelected
                            ? 'bg-racing-orange/20 border-racing-orange'
                            : 'bg-metal-100 border-paper-border dark:bg-black/40 dark:border-garage-border'
                        }`}
                      >
                        <Text
                          className={`text-xs font-mono font-bold ${
                            isSelected ? 'text-racing-orange' : 'text-metal-700 dark:text-ink-secondary'
                          }`}
                          numberOfLines={1}
                        >
                          {s.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            </View>
          </View>

          {/* 比對統計指標列 */}
          <View className="flex-row items-center justify-between mt-3 px-1">
            <View className="flex-row items-center gap-2">
              <View className="flex-row items-center bg-metal-200 dark:bg-garage-elevated/80 px-2 py-0.5 rounded border border-paper-border dark:border-garage-border">
                <Text className="text-[10px] font-mono text-metal-600 dark:text-ink-muted">
                  {t('modifications.compareModal.statUnchanged', { count: compareResult.stats.unchangedCount })}
                </Text>
              </View>
              <View className="flex-row items-center bg-racing-orange/15 px-2 py-0.5 rounded border border-racing-orange/30">
                <Text className="text-[10px] font-mono text-racing-orange font-bold">
                  {t('modifications.compareModal.statChanged', { count: compareResult.stats.changedCount })}
                </Text>
              </View>
              <View className="flex-row items-center bg-racing-green/15 px-2 py-0.5 rounded border border-racing-green/30">
                <Text className="text-[10px] font-mono text-racing-green font-bold">
                  {t('modifications.compareModal.statAdded', { count: compareResult.stats.addedCount })}
                </Text>
              </View>
              <View className="flex-row items-center bg-racing-red/15 px-2 py-0.5 rounded border border-racing-red/30">
                <Text className="text-[10px] font-mono text-racing-red font-bold">
                  {t('modifications.compareModal.statRemoved', { count: compareResult.stats.removedCount })}
                </Text>
              </View>
            </View>

            <Text className="text-[10px] font-mono text-metal-500 dark:text-ink-faint">
              {t('modifications.compareModal.totalParams', { count: compareResult.stats.totalParams })}
            </Text>
          </View>

          {/* 完全相同提示 Banner */}
          {compareResult.isIdentical && compareResult.stats.totalParams > 0 && (
            <View className="mt-3 bg-racing-green/10 border border-racing-green/30 p-3 rounded-xl flex-row items-center justify-center">
              <Ionicons name="checkmark-circle" size={16} color="#10b981" />
              <Text className="text-racing-green font-mono font-bold text-xs ml-1.5">
                {t('modifications.compareModal.identical')}
              </Text>
            </View>
          )}

          {/* 參數差異列表 */}
          <ScrollView showsVerticalScrollIndicator={false} className="mt-3 mb-4">
            {compareResult.diffs.length === 0 ? (
              <View className="py-12 items-center justify-center">
                <MaterialCommunityIcons name="tune-vertical-variant" size={36} color="#71717a" />
                <Text className="text-metal-500 dark:text-ink-faint font-mono text-xs mt-2">
                  {t('modifications.compareModal.empty')}
                </Text>
              </View>
            ) : (
              <View className="space-y-2">
                {compareResult.diffs.map((diff) => {
                  const badge = getBadgeStyle(diff.status);
                  return (
                    <View
                      key={diff.name}
                      className="bg-metal-100 dark:bg-garage-card/60 p-3 rounded-xl border border-paper-border dark:border-garage-border"
                    >
                      <View className="flex-row items-center justify-between mb-1.5">
                        <Text className="text-metal-900 dark:text-ink-primary font-bold text-sm font-mono flex-1 mr-2" numberOfLines={1}>
                          {diff.name}
                        </Text>
                        <View className={`px-2 py-0.5 rounded border ${badge.bg} ${badge.border}`}>
                          <Text className={`text-[10px] font-mono font-bold ${badge.text}`}>
                            {badge.label}
                          </Text>
                        </View>
                      </View>

                      {/* 雙版本數值對比視圖 */}
                      <View className="flex-row items-center justify-between pt-1 border-t border-paper-border dark:border-garage-border">
                        {/* A 數值 */}
                        <View className="flex-1">
                          <Text className="text-[10px] font-mono text-metal-500 dark:text-ink-faint mb-0.5">
                            {setA?.name || t('modifications.compareModal.versionA')}
                          </Text>
                          <Text className="text-metal-700 dark:text-ink-secondary font-mono text-xs">
                            {diff.valueA !== null ? `${diff.valueA} ${diff.unitA || ''}` : t('modifications.compareModal.noneValue')}
                          </Text>
                        </View>

                        <Ionicons name="arrow-forward" size={14} color="#71717a" />

                        {/* B 數值 */}
                        <View className="flex-1 items-end">
                          <Text className="text-[10px] font-mono text-metal-500 dark:text-ink-faint mb-0.5">
                            {setB?.name || t('modifications.compareModal.versionB')}
                          </Text>
                          <Text
                            className={`font-mono text-xs font-bold ${
                              diff.status === 'CHANGED'
                                ? 'text-racing-orange'
                                : diff.status === 'ADDED'
                                ? 'text-racing-green'
                                : diff.status === 'REMOVED'
                                ? 'text-racing-red'
                                : 'text-metal-700 dark:text-ink-secondary'
                            }`}
                          >
                            {diff.valueB !== null ? `${diff.valueB} ${diff.unitB || ''}` : t('modifications.compareModal.removedValue')}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};
