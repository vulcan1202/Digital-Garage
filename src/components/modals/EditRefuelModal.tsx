import { useKeyboardBottomInset } from '../../hooks/useKeyboardBottomInset';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../hooks/useTheme';
import { useUpdateRefuel } from '../../hooks/queries/useFuel';
import { computeRefuelFields, sanitizeTotalInput } from '../../utils/calculators/refuelComplement';
import { findLatestMileageRef } from '../../utils/validators/mileageRegression';
import { useTimelineMileageScan } from '../../hooks/useTimelineMileageScan';
import { RefuelRow, FuelType } from '../../types/database';
import { DatePickerInput } from '../common/DatePickerInput';

interface EditRefuelModalProps {
  visible: boolean;
  onClose: () => void;
  record: RefuelRow | null;
  onSuccess?: () => void;
}

const FUEL_OPTIONS: FuelType[] = [
  'gasoline_98',
  'gasoline_95',
  'gasoline_92',
  'diesel',
  'premium_diesel',
  'electric',
  'hybrid',
  'other',
];

export const EditRefuelModal: React.FC<EditRefuelModalProps> = ({
  visible,
  onClose,
  record,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const { resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const updateRefuel = useUpdateRefuel();
  const { inset: rawKeyboardInset, onContainerLayout } = useKeyboardBottomInset();
  const androidKeyboardInset = Platform.OS === 'android' ? rawKeyboardInset : 0;

  const [refuelDate, setRefuelDate] = useState('');
  const [mileage, setMileage] = useState('');
  const [volume, setVolume] = useState('');
  const [pricePerUnit, setPricePerUnit] = useState('');
  const [totalCost, setTotalCost] = useState('');
  const [fuelType, setFuelType] = useState<FuelType>('gasoline_95');
  const [volumeIsManual, setVolumeIsManual] = useState(false);
  const [totalIsManual, setTotalIsManual] = useState(false);

  // 里程倒退檢查資料源：Modal 開啟時單次抓取該車時間軸（送出時排除自身記錄後比對）
  const timelineRows = useTimelineMileageScan(record?.vehicle_id, visible);

  // 開啟時載入記錄：記錄值為權威（旗標均為 manual），清空欄位後才恢復自動互算
  useEffect(() => {
    if (record && visible) {
      setRefuelDate(record.refuel_date ? record.refuel_date.substring(0, 10) : new Date().toISOString().substring(0, 10));
      setMileage(record.mileage != null ? String(record.mileage) : '');
      const volText = record.volume != null ? String(record.volume) : '';
      const totalText = record.total_cost != null ? String(record.total_cost) : '';
      setVolume(volText);
      setPricePerUnit(record.price_per_unit != null ? String(record.price_per_unit) : '');
      setTotalCost(totalText);
      setVolumeIsManual(volText !== '');
      setTotalIsManual(totalText !== '');
      setFuelType(record.fuel_type || 'gasoline_95');
    }
  }, [record, visible]);

  const handleVolumeChange = (val: string) => {
    setVolume(val);
    setVolumeIsManual(val !== '');
  };

  const handlePriceChange = (val: string) => {
    setPricePerUnit(val);
  };

  // 總金額僅整數（TWD 最小單位 1 元）：輸入層剝除所有非 0–9 字元；清空時回到自動狀態
  const handleTotalCostChange = (raw: string) => {
    const text = sanitizeTotalInput(raw);
    setTotalCost(text);
    setTotalIsManual(text !== '');
  };

  const handleSubmit = async () => {
    if (!record) return;

    const parsedMileage = parseInt(mileage, 10);
    const parsedVolume = parseFloat(volume);
    const parsedPrice = pricePerUnit.trim() ? parseFloat(pricePerUnit) : null;
    const parsedTotal = parseFloat(totalCost);

    if (isNaN(parsedMileage) || parsedMileage < 0) {
      Alert.alert(t('common.status.error'), t('fuel.validation.mileageRequired'));
      return;
    }

    // 里程倒退檢查：排除自身記錄後，新里程不得低於日期最近的一筆有效里程記錄
    const latestMileage = findLatestMileageRef(timelineRows, {
      excludeEventType: 'refuel',
      excludeEventId: record.id,
    });
    if (latestMileage !== null && parsedMileage < latestMileage.mileage) {
      Alert.alert(
        t('common.status.error'),
        t('fuel.validation.mileageBelowLatest', { date: latestMileage.eventDate, mileage: latestMileage.mileage })
      );
      return;
    }

    // 手動輸入的無效值：沿用既有訊息（手動欄位不被互算掩蓋）
    if (volumeIsManual && (!Number.isFinite(parsedVolume) || parsedVolume <= 0)) {
      Alert.alert(t('common.status.error'), t('fuel.validation.volumePositive'));
      return;
    }
    if (totalIsManual && (!Number.isFinite(parsedTotal) || parsedTotal < 0)) {
      Alert.alert(t('common.status.error'), t('fuel.validation.costPositive'));
      return;
    }

    // 遺失值檢查：每公升油價為必填
    if (parsedPrice === null || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      Alert.alert(t('common.status.error'), t('fuel.validation.priceRequired'));
      return;
    }

    // 送出前最終閘門（僅按下儲存時計算 V／T 互補）；失敗 → 提示並中止（不寫入）
    const complement = computeRefuelFields({
      volume: parsedVolume,
      total: parsedTotal,
      price: parsedPrice,
      volumeIsManual,
      totalIsManual,
    });
    if (!complement.ok) {
      Alert.alert(t('common.status.error'), t(`fuel.validation.${complement.error}`));
      return;
    }

    try {
      await updateRefuel.mutateAsync({
        id: record.id,
        data: {
          refuel_date: refuelDate || new Date().toISOString().substring(0, 10),
          mileage: parsedMileage,
          volume: complement.volume,
          price_per_unit: parsedPrice,
          total_cost: complement.total,
          fuel_type: fuelType,
        },
      });

      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('fuel.validation.updateFailed');
      Alert.alert(t('common.status.error'), msg);
    }
  };

  const modalBody = (
    <View className="flex-1 justify-end bg-black/60" style={{ paddingBottom: androidKeyboardInset }} onLayout={onContainerLayout}>
      <View className="bg-paper-card dark:bg-garage-card border-t border-paper-border dark:border-garage-border rounded-t-3xl max-h-[88%] flex-1 justify-between p-6">
          {/* Header */}
          <View className="flex-row items-center justify-between pb-4 border-b border-paper-border dark:border-garage-border">
            <View className="flex-row items-center">
              <View className="w-10 h-10 rounded-full bg-emerald-500/10 items-center justify-center mr-3">
                <Ionicons name="water-outline" size={20} color="#10B981" />
              </View>
              <Text className="text-xl font-bold text-metal-900 dark:text-ink-primary">{t('fuel.editRefuel')}</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              className="w-8 h-8 rounded-full bg-black/[0.05] dark:bg-white/10 items-center justify-center"
            >
              <Ionicons name="close" size={20} color={isDark ? '#a1a1aa' : '#52525b'} />
            </TouchableOpacity>
          </View>

          <ScrollView
            className="flex-1 mt-4"
            contentContainerStyle={{ paddingBottom: 60 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* 日期與里程 */}
            <View className="flex-row gap-3 mb-4">
              <DatePickerInput
                label={t('fuel.fields.date')}
                required
                value={refuelDate}
                onChange={setRefuelDate}
                maximumDate={new Date()}
                containerClassName="flex-1"
              />
              <View className="flex-1">
                <Text className="text-xs font-semibold text-metal-600 dark:text-ink-muted mb-1.5">{t('fuel.fields.odometer')} *</Text>
                <TextInput
                  value={mileage}
                  onChangeText={setMileage}
                  keyboardType="numeric"
                  placeholder={t('fuel.fields.odometerPlaceholder')}
                  placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                  className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border text-metal-900 dark:text-ink-primary rounded-xl px-3.5 py-2.5 text-sm"
                />
              </View>
            </View>

            {/* 燃料種類 */}
            <View className="mb-4">
              <Text className="text-xs font-semibold text-metal-600 dark:text-ink-muted mb-1.5">{t('fuel.fields.fuelType')}</Text>
              <View className="flex-row flex-wrap gap-2">
                {FUEL_OPTIONS.map((opt) => (
                  <TouchableOpacity
                    key={opt}
                    onPress={() => setFuelType(opt)}
                    className={`px-3 py-2 rounded-xl border ${
                      fuelType === opt
                        ? 'bg-emerald-500/20 border-emerald-500'
                        : 'bg-metal-100 border-paper-border dark:bg-garage-bg dark:border-garage-border'
                    }`}
                  >
                    <Text
                      className={`text-xs font-medium ${
                        fuelType === opt ? 'text-emerald-400 font-bold' : 'text-metal-600 dark:text-ink-muted'
                      }`}
                    >
                      {t(`fuel.types.${opt}`)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* 公升數與單價 */}
            <View className="flex-row gap-3 mb-4">
              <View className="flex-1">
                <Text className="text-xs font-semibold text-metal-600 dark:text-ink-muted mb-1.5">{t('fuel.fields.volume')} *</Text>
                <TextInput
                  value={volume}
                  onChangeText={handleVolumeChange}
                  keyboardType="numeric"
                  placeholder={t('fuel.fields.volumePlaceholder')}
                  placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                  className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border text-metal-900 dark:text-ink-primary rounded-xl px-3.5 py-2.5 text-sm"
                />
              </View>
              <View className="flex-1">
                <Text className="text-xs font-semibold text-metal-600 dark:text-ink-muted mb-1.5">{t('fuel.fields.pricePerUnit')} *</Text>
                <TextInput
                  value={pricePerUnit}
                  onChangeText={handlePriceChange}
                  keyboardType="numeric"
                  placeholder={t('fuel.fields.pricePerUnitPlaceholder')}
                  placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                  className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border text-metal-900 dark:text-ink-primary rounded-xl px-3.5 py-2.5 text-sm"
                />
              </View>
            </View>

            {/* 總費用 */}
            <View className="mb-6">
              <Text className="text-xs font-semibold text-metal-600 dark:text-ink-muted mb-1.5">{t('fuel.fields.totalCost')} *</Text>
              <TextInput
                value={totalCost}
                onChangeText={handleTotalCostChange}
                keyboardType="number-pad"
                placeholder={t('fuel.fields.totalCostPlaceholder')}
                placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border text-metal-900 dark:text-ink-primary rounded-xl px-3.5 py-2.5 text-sm"
              />
            </View>

            {/* Actions */}
            <View className="flex-row gap-3 mb-6">
              <TouchableOpacity
                onPress={onClose}
                className="flex-1 py-3.5 rounded-xl bg-black/[0.05] dark:bg-white/10 border border-paper-border dark:border-garage-border items-center justify-center"
              >
                <Text className="text-metal-700 dark:text-ink-secondary font-semibold">{t('common.actions.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleSubmit}
                disabled={updateRefuel.isPending}
                className="flex-1 py-3.5 rounded-xl bg-emerald-600 items-center justify-center flex-row gap-2 shadow-lg shadow-emerald-900/30"
              >
                {updateRefuel.isPending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
                    <Text className="text-ink-primary font-bold">{t('fuel.actions.saveChanges')}</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
    </View>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      {Platform.OS === 'ios' ? (
        <KeyboardAvoidingView behavior="padding" className="flex-1">
          {modalBody}
        </KeyboardAvoidingView>
      ) : (
        modalBody
      )}
    </Modal>
  );
};
