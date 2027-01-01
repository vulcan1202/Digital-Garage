import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../hooks/useTheme';
import { useAddRefuel } from '../../hooks/queries/useFuel';
import { useFuelPrices } from '../../hooks/queries/useFuelPrice';
import { DatePickerInput } from '../common/DatePickerInput';
import { FuelType } from '../../types/database';
import { useKeyboardBottomInset } from '../../hooks/useKeyboardBottomInset';
import { resolveDefaultFuelType, resolveFuelPriceState } from '../../utils/fuelPrice';
import { getTaiwanTodayString } from '../../utils/taiwanDate';

interface AddRefuelModalProps {
  visible: boolean;
  vehicleId: number;
  currentVehicleMileage?: number;
  /** 車輛設定油品，用於決定新增時的預設油品（可加油品才跟隨） */
  vehicleFuelType?: FuelType | null;
  onClose: () => void;
}

const FUEL_TYPES: FuelType[] = [
  'gasoline_98',
  'gasoline_95',
  'gasoline_92',
  'diesel',
  'premium_diesel',
  'electric',
  'hybrid',
  'other',
];

export const AddRefuelModal: React.FC<AddRefuelModalProps> = ({
  visible,
  vehicleId,
  currentVehicleMileage,
  vehicleFuelType,
  onClose,
}) => {
  const { t } = useTranslation();
  const { resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const today = getTaiwanTodayString();
  const [refuelDate, setRefuelDate] = useState(today);
  const [mileage, setMileage] = useState(currentVehicleMileage ? String(currentVehicleMileage) : '');
  const [volume, setVolume] = useState('');
  const [totalCost, setTotalCost] = useState('');
  const [pricePerUnit, setPricePerUnit] = useState('');
  const [selectedFuelType, setSelectedFuelType] = useState<FuelType>(() => resolveDefaultFuelType(vehicleFuelType));
  const [priceSource, setPriceSource] = useState<'auto' | 'manual'>('auto');
  const [totalManuallyEdited, setTotalManuallyEdited] = useState(false);

  const addRefuelMutation = useAddRefuel();
  const { data: fuelPriceData, isFetching: isPriceFetching } = useFuelPrices(refuelDate);
  const { inset: rawKeyboardInset, onContainerLayout } = useKeyboardBottomInset();
  const androidKeyboardInset = Platform.OS === 'android' ? rawKeyboardInset : 0;

  // 每次開啟 Modal：預設油品跟隨車輛設定，並回到自動牌價模式
  useEffect(() => {
    if (!visible) return;
    setSelectedFuelType(resolveDefaultFuelType(vehicleFuelType));
    setPriceSource('auto');
    setTotalManuallyEdited(false);
  }, [visible, vehicleFuelType]);

  // 純函式決定單價欄位狀態（自動牌價／離線快取／載入中／查無油價／手動覆寫）
  const resolvedPrice = useMemo(
    () =>
      resolveFuelPriceState({
        mode: priceSource,
        fuelType: selectedFuelType,
        refuelDate,
        isFetching: isPriceFetching,
        quotes: fuelPriceData?.prices,
        fromCache: fuelPriceData?.fromCache ?? false,
      }),
    [priceSource, selectedFuelType, refuelDate, isPriceFetching, fuelPriceData]
  );

  // 自動／離線牌價帶入單價欄位；查無油價時清空自動欄位（手動模式不動）
  useEffect(() => {
    if (!visible) return;
    if (resolvedPrice.status === 'official' || resolvedPrice.status === 'offline') {
      if (resolvedPrice.priceText !== null) {
        setPricePerUnit(resolvedPrice.priceText);
      }
    } else if (resolvedPrice.status === 'unavailable' && priceSource === 'auto') {
      setPricePerUnit('');
    }
  }, [resolvedPrice, visible, priceSource]);

  // 單價或加油量變動時自動重算總額（使用者手動編輯總額後不覆蓋，直到再次改動單價／油量）
  useEffect(() => {
    if (!visible || totalManuallyEdited) return;
    const v = parseFloat(volume);
    const p = parseFloat(pricePerUnit);
    if (!isNaN(v) && !isNaN(p) && v > 0 && p > 0) {
      setTotalCost((v * p).toFixed(2));
    }
  }, [pricePerUnit, volume, totalManuallyEdited, visible]);

  const handleVolumeChange = (text: string) => {
    setVolume(text);
    setTotalManuallyEdited(false);
  };

  const handlePricePerUnitChange = (text: string) => {
    setPricePerUnit(text);
    setPriceSource('manual');
    setTotalManuallyEdited(false);
  };

  const handleTotalCostChange = (text: string) => {
    setTotalCost(text);
    setTotalManuallyEdited(true);
  };

  const handleSelectFuelType = (fType: FuelType) => {
    setSelectedFuelType(fType);
    setPriceSource('auto');
    setTotalManuallyEdited(false);
  };

  const handleResetToOfficial = () => {
    setPriceSource('auto');
    setTotalManuallyEdited(false);
  };

  const resetForm = () => {
    setRefuelDate(today);
    setMileage(currentVehicleMileage ? String(currentVehicleMileage) : '');
    setVolume('');
    setTotalCost('');
    setPricePerUnit('');
    setSelectedFuelType(resolveDefaultFuelType(vehicleFuelType));
    setPriceSource('auto');
    setTotalManuallyEdited(false);
  };

  const handleSubmit = async () => {
    const mileageNum = parseInt(mileage, 10);
    const volumeNum = parseFloat(volume);
    const totalCostNum = parseFloat(totalCost);
    const unitPriceNum = pricePerUnit ? parseFloat(pricePerUnit) : null;

    if (isNaN(mileageNum) || mileageNum < 0) {
      Alert.alert(t('common.status.error'), t('fuel.validation.mileageRequired'));
      return;
    }

    if (isNaN(volumeNum) || volumeNum <= 0) {
      Alert.alert(t('common.status.error'), t('fuel.validation.volumePositive'));
      return;
    }

    if (isNaN(totalCostNum) || totalCostNum < 0) {
      Alert.alert(t('common.status.error'), t('fuel.validation.costPositive'));
      return;
    }

    try {
      await addRefuelMutation.mutateAsync({
        vehicle_id: vehicleId,
        refuel_date: refuelDate.trim() || today,
        mileage: mileageNum,
        volume: volumeNum,
        total_cost: totalCostNum,
        price_per_unit: unitPriceNum,
        fuel_type: selectedFuelType,
      });

      Alert.alert(t('common.status.success'), t('fuel.validation.saveSuccess', { volume: volumeNum }));
      resetForm();
      onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('fuel.validation.saveFailed');
      Alert.alert(t('common.status.error'), message);
    }
  };

  // 單價欄位下方提示列（中油牌價／離線快取／載入中／查無油價／手動修改）
  const renderPriceHint = () => {
    if (resolvedPrice.status === 'manual') {
      return (
        <View className="flex-row items-center justify-between bg-metal-100 dark:bg-garage-bg/80 border border-paper-border dark:border-garage-border rounded-lg px-3 py-2">
          <View className="flex-row items-center flex-1 mr-2">
            <Ionicons name="create-outline" size={12} color={isDark ? '#a1a1aa' : '#52525b'} />
            <Text className="text-[10px] font-mono text-metal-600 dark:text-ink-muted ml-1.5">{t('fuel.price.manualOverride')}</Text>
          </View>
          <TouchableOpacity onPress={handleResetToOfficial} hitSlop={8} className="flex-row items-center">
            <Ionicons name="refresh-outline" size={12} color="#007aff" />
            <Text className="text-[10px] font-mono font-bold text-racing-blue ml-1">
              {t('fuel.price.resetToOfficial')}
            </Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (resolvedPrice.status === 'loading') {
      return (
        <View className="flex-row items-center">
          <ActivityIndicator size="small" color="#71717a" style={{ transform: [{ scale: 0.6 }] }} />
          <Text className="text-[10px] font-mono text-metal-600 dark:text-ink-muted ml-1">{t('fuel.price.loading')}</Text>
        </View>
      );
    }

    if (resolvedPrice.status === 'official' || resolvedPrice.status === 'offline') {
      const isOffline = resolvedPrice.status === 'offline';
      return (
        <View>
          <View className="flex-row items-center flex-wrap">
            <View
              className={`flex-row items-center rounded-md px-2 py-1 border ${
                isOffline
                  ? 'bg-racing-amber/10 border-racing-amber/30'
                  : 'bg-racing-blue/10 border-racing-blue/25'
              }`}
            >
              <Ionicons
                name={isOffline ? 'cloud-offline-outline' : 'pricetag-outline'}
                size={11}
                color={isOffline ? '#f59e0b' : '#007aff'}
              />
              <Text
                className={`text-[10px] font-mono font-bold ml-1 ${
                  isOffline ? 'text-racing-amber' : 'text-racing-blue'
                }`}
              >
                {t(isOffline ? 'fuel.price.offlineBadge' : 'fuel.price.officialBadge')}
              </Text>
            </View>
            {resolvedPrice.effectiveDate ? (
              <Text className="text-[10px] font-mono text-metal-600 dark:text-ink-muted ml-2">
                {t('fuel.price.effectiveFrom', { date: resolvedPrice.effectiveDate })}
              </Text>
            ) : null}
          </View>
          <Text className="text-[9px] leading-4 font-mono text-metal-500 dark:text-ink-faint mt-1.5">
            {t('fuel.price.disclaimer')}
          </Text>
        </View>
      );
    }

    return (
      <View className="flex-row items-center">
        <Ionicons name="information-circle-outline" size={12} color="#71717a" />
        <Text className="text-[10px] font-mono text-metal-600 dark:text-ink-muted ml-1.5">{t('fuel.price.unavailable')}</Text>
      </View>
    );
  };

  const modalBody = (
    <View className="flex-1 bg-black/80 justify-end" style={{ paddingBottom: androidKeyboardInset }} onLayout={onContainerLayout}>
      <View className="bg-paper-card dark:bg-garage-card rounded-t-3xl border-t border-paper-border dark:border-garage-border p-6 max-h-[88%] flex-1 justify-between">
            {/* Modal Header */}
            <View className="flex-row items-center justify-between pb-4 border-b border-paper-border dark:border-garage-border">
              <View>
                <Text className="text-[10px] font-mono tracking-[0.2em] text-racing-blue uppercase font-bold">
                  TELEMETRY LOG
                </Text>
                <Text className="text-xl font-bold text-metal-900 dark:text-ink-primary tracking-tight mt-0.5">
                  {t('fuel.addRefuel')}
                </Text>
              </View>
              <TouchableOpacity
                onPress={onClose}
                className="w-8 h-8 rounded-full bg-black/[0.05] dark:bg-white/10 items-center justify-center"
              >
                <Ionicons name="close" size={18} color={isDark ? '#fff' : '#18181b'} />
              </TouchableOpacity>
            </View>

            <ScrollView
              className="flex-1 mt-4"
              contentContainerStyle={{ paddingBottom: 60 }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {/* 油品選擇器 (Horizontal Pill Selector) */}
              <View className="mb-4">
                <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-2">
                  {t('fuel.fields.fuelType')}
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {FUEL_TYPES.map((fType) => {
                    const isSelected = selectedFuelType === fType;
                    return (
                      <TouchableOpacity
                        key={fType}
                        onPress={() => handleSelectFuelType(fType)}
                        className={`px-3 py-1.5 rounded-lg border ${
                          isSelected
                            ? 'bg-racing-blue/20 border-racing-blue'
                            : 'bg-metal-100 border-paper-border dark:bg-garage-bg dark:border-garage-border'
                        }`}
                      >
                        <Text
                          className={`text-xs font-mono font-bold ${
                            isSelected ? 'text-racing-blue' : 'text-metal-600 dark:text-ink-muted'
                          }`}
                        >
                          {t(`fuel.types.${fType}`)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              {/* 日期與加油當前里程 */}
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
                  <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
                    {t('fuel.fields.odometer')} *
                  </Text>
                  <TextInput
                    value={mileage}
                    onChangeText={setMileage}
                    placeholder={t('fuel.fields.odometerPlaceholder')}
                    placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                    keyboardType="numeric"
                    className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-xl px-3.5 py-2.5 text-metal-900 dark:text-ink-primary font-mono text-sm"
                  />
                </View>
              </View>

              {/* 加油公升數與每公升單價 */}
              <View className="flex-row gap-3 mb-2">
                <View className="flex-1">
                  <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
                    {t('fuel.fields.volume')} *
                  </Text>
                  <TextInput
                    value={volume}
                    onChangeText={handleVolumeChange}
                    placeholder={t('fuel.fields.volumePlaceholder')}
                    placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                    keyboardType="decimal-pad"
                    className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-xl px-3.5 py-2.5 text-metal-900 dark:text-ink-primary font-mono text-sm"
                  />
                </View>

                <View className="flex-1">
                  <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
                    {t('fuel.fields.pricePerUnit')}
                  </Text>
                  <TextInput
                    value={pricePerUnit}
                    onChangeText={handlePricePerUnitChange}
                    placeholder={t('fuel.fields.pricePerUnitPlaceholder')}
                    placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                    keyboardType="decimal-pad"
                    className={`bg-metal-100 dark:bg-garage-bg border rounded-xl px-3.5 py-2.5 text-metal-900 dark:text-ink-primary font-mono text-sm ${
                      priceSource === 'auto' &&
                      (resolvedPrice.status === 'official' || resolvedPrice.status === 'offline')
                        ? 'border-racing-blue/50'
                        : 'border-paper-border dark:border-garage-border'
                    }`}
                  />
                </View>
              </View>

              {/* 中油牌價提示列 */}
              <View className="mb-4">{renderPriceHint()}</View>

              {/* 總費用 */}
              <View className="mb-6">
                <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
                  {t('fuel.fields.totalCost')} *
                </Text>
                <TextInput
                  value={totalCost}
                  onChangeText={handleTotalCostChange}
                  placeholder={t('fuel.fields.totalCostPlaceholder')}
                  placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                  keyboardType="decimal-pad"
                  className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-xl px-3.5 py-2.5 text-racing-blue font-mono font-bold text-base"
                />
              </View>

              {/* Action Buttons */}
              <View className="flex-row gap-3 mb-4">
                <TouchableOpacity
                  onPress={onClose}
                  className="flex-1 py-3.5 rounded-full bg-black/[0.04] dark:bg-white/[0.05] border border-paper-border dark:border-garage-border items-center justify-center"
                >
                  <Text className="text-metal-700 dark:text-ink-secondary font-mono text-xs">{t('common.actions.cancel')}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleSubmit}
                  disabled={addRefuelMutation.isPending}
                  className="flex-2 flex-row items-center justify-center rounded-full bg-racing-blue px-6 py-3.5 flex-1"
                >
                  {addRefuelMutation.isPending ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <>
                      <Text className="text-ink-primary font-bold font-mono text-xs mr-2">
                        {t('fuel.actions.saveRefuel')}
                      </Text>
                      <View className="w-5 h-5 rounded-full bg-white/20 items-center justify-center">
                        <Ionicons name="checkmark" size={12} color="#fff" />
                      </View>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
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
