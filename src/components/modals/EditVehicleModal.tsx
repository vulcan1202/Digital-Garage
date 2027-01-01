import React, { useState, useEffect } from 'react';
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
import { useUpdateVehicle } from '../../hooks/queries/useVehicles';
import { useKeyboardBottomInset } from '../../hooks/useKeyboardBottomInset';
import { DatePickerInput } from '../common/DatePickerInput';
import { VehicleType, FuelType, VehicleWithCover } from '../../types/database';
import type { TranslationKey } from '../../i18n/types';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../hooks/useTheme';

interface EditVehicleModalProps {
  visible: boolean;
  vehicle: VehicleWithCover | null;
  onClose: () => void;
  onDelete?: () => void;
}

const FUEL_TYPES: FuelType[] = [
  'gasoline_92',
  'gasoline_95',
  'gasoline_98',
  'diesel',
  'premium_diesel',
  'electric',
  'hybrid',
  'other',
];

export const EditVehicleModal: React.FC<EditVehicleModalProps> = ({
  visible,
  vehicle,
  onClose,
  onDelete,
}) => {
  const { t } = useTranslation();
  const { resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('car');
  const [manufactureDate, setManufactureDate] = useState('');
  const [registrationDate, setRegistrationDate] = useState('');
  const [currentMileage, setCurrentMileage] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [fuelType, setFuelType] = useState<FuelType | null>(null);
  const [engineDisplacement, setEngineDisplacement] = useState('');
  const [licensePlate, setLicensePlate] = useState('');

  const updateVehicleMutation = useUpdateVehicle();
  const { inset: rawKeyboardInset, onContainerLayout } = useKeyboardBottomInset();
  const androidKeyboardInset = Platform.OS === 'android' ? rawKeyboardInset : 0;

  useEffect(() => {
    if (vehicle) {
      setBrand(vehicle.brand);
      setModel(vehicle.model);
      setVehicleType(vehicle.vehicle_type || 'car');
      // 若車輛有 manufacture_date，取前 7 碼 YYYY-MM；若只有 year 則回退 `${year}-01`
      const initManufactureDate = vehicle.manufacture_date 
        ? vehicle.manufacture_date.slice(0, 7)
        : (vehicle.year ? `${vehicle.year}-01` : '');
      setManufactureDate(initManufactureDate);
      setRegistrationDate(vehicle.registration_date || '');
      setCurrentMileage(String(vehicle.current_mileage));
      setPurchaseDate(vehicle.purchase_date || '');
      setPurchasePrice(vehicle.purchase_price !== null && vehicle.purchase_price !== undefined ? String(vehicle.purchase_price) : '');
      setFuelType(vehicle.fuel_type || null);
      setEngineDisplacement(vehicle.engine_displacement_cc ? String(vehicle.engine_displacement_cc) : '');
      setLicensePlate(vehicle.license_plate || '');
    }
  }, [vehicle]);

  const handleUpdate = async () => {
    if (!vehicle) return;
    if (!brand.trim() || !model.trim()) {
      Alert.alert(t('vehicle.form.brandRequiredTitle'), t('vehicle.form.brandRequiredMsg'));
      return;
    }

    const mileageNum = parseInt(currentMileage, 10);
    if (currentMileage && (isNaN(mileageNum) || mileageNum < 0)) {
      Alert.alert(t('vehicle.form.invalidMileageTitle'), t('vehicle.form.invalidMileageMsg'));
      return;
    }

    if (!isNaN(mileageNum) && mileageNum < vehicle.initial_mileage) {
      Alert.alert(
        t('vehicle.form.mileageLogicTitle'),
        t('vehicle.form.mileageLogicMsg', {
          mileage: mileageNum,
          initial: vehicle.initial_mileage,
        })
      );
      return;
    }

    // 由出廠日期自動解析西元年份，或沿用車輛既有年份
    const derivedYear = manufactureDate.trim()
      ? parseInt(manufactureDate.split('-')[0], 10)
      : (vehicle.year || null);
    const yearNum = derivedYear && !isNaN(derivedYear) ? derivedYear : null;

    let priceNum: number | null = null;
    if (purchasePrice.trim()) {
      const parsed = parseFloat(purchasePrice.trim());
      if (isNaN(parsed) || parsed < 0) {
        Alert.alert(t('vehicle.form.editPriceTitle'), t('vehicle.form.editPriceMsg'));
        return;
      }
      priceNum = parsed;
    }

    let ccNum: number | null = null;
    if (engineDisplacement.trim()) {
      const parsed = parseInt(engineDisplacement.trim(), 10);
      if (isNaN(parsed) || parsed <= 0) {
        Alert.alert(t('vehicle.form.displacementTitle'), t('vehicle.form.editDisplacementMsg'));
        return;
      }
      ccNum = parsed;
    }

    try {
      await updateVehicleMutation.mutateAsync({
        id: vehicle.id,
        data: {
          brand: brand.trim(),
          model: model.trim(),
          vehicle_type: vehicleType,
          year: yearNum,
          manufacture_date: manufactureDate.trim() || null,
          registration_date: registrationDate.trim() || null,
          purchase_date: purchaseDate.trim() || null,
          purchase_price: priceNum,
          fuel_type: fuelType,
          engine_displacement_cc: ccNum,
          license_plate: licensePlate.trim() || null,
          current_mileage: !isNaN(mileageNum) ? mileageNum : vehicle.current_mileage,
        },
      });

      Alert.alert(t('vehicle.form.updateSuccessTitle'), t('vehicle.form.updateSuccessMsg'));
      onClose();
    } catch (err: unknown) {
      let message = err instanceof Error ? err.message : t('vehicle.form.updateFailedMsg');
      if (message.includes('vehicle_type') || message.includes('not-null') || message.includes('not null')) {
        message = t('vehicle.form.typeRequiredMsg');
      } else if (message.includes('failed to') || message.includes('SQLSTATE') || message.includes('ERROR:')) {
        message = t('vehicle.form.systemErrorMsg');
      }
      Alert.alert(t('vehicle.form.updateFailedTitle'), message);
    }
  };

  if (!vehicle) return null;

  const modalBody = (
    <View
      className="flex-1 bg-black/80 justify-end"
      style={{ paddingBottom: androidKeyboardInset }}
      onLayout={onContainerLayout}
    >
      <View className="bg-paper-card dark:bg-garage-card rounded-t-3xl border-t border-paper-border dark:border-garage-border p-6 max-h-[88%]">
        {/* Modal Header */}
        <View className="flex-row items-center justify-between pb-4 border-b border-paper-border dark:border-garage-border">
          <View>
            <Text className="text-[10px] font-mono tracking-[0.2em] text-racing-orange uppercase font-bold">
              FLEET MANAGEMENT
            </Text>
            <Text className="text-xl font-bold text-metal-900 dark:text-ink-primary tracking-tight mt-0.5">
              {t('vehicle.form.editHeader')}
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
          className="mt-4"
          contentContainerStyle={{ paddingBottom: 60 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Vehicle Type Selector */}
          <View className="mb-4">
            <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-2">
              {t('vehicle.form.vehicleTypeLabel')}
            </Text>
            <View className="flex-row gap-2">
              {(
                [
                  { type: 'car', labelKey: 'vehicle.form.typeCar', icon: 'car-sport' },
                  { type: 'motorcycle', labelKey: 'vehicle.form.typeMotorcycle', icon: 'bicycle' },
                  { type: 'other', labelKey: 'vehicle.form.typeOther', icon: 'grid' },
                ] as const
              ).map((item) => {
                const isSelected = vehicleType === item.type;
                return (
                  <TouchableOpacity
                    key={item.type}
                    onPress={() => setVehicleType(item.type)}
                    className={`flex-1 py-3 px-2 rounded-xl border flex-row items-center justify-center gap-1.5 ${
                      isSelected
                        ? 'bg-racing-orange/15 border-racing-orange'
                        : 'bg-metal-100 border-paper-border dark:bg-garage-bg dark:border-garage-border'
                    }`}
                  >
                    <Ionicons
                      name={item.icon as any}
                      size={16}
                      color={isSelected ? '#ff4d00' : isDark ? '#a1a1aa' : '#52525b'}
                    />
                    <Text
                      className={`text-xs font-mono font-bold ${
                        isSelected ? 'text-racing-orange' : 'text-metal-600 dark:text-ink-muted'
                      }`}
                    >
                      {t(item.labelKey)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Brand & Model */}
          <View className="flex-row gap-3 mb-4">
            <View className="flex-1">
              <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
                {t('vehicle.form.brandLabel')}
              </Text>
              <TextInput
                value={brand}
                onChangeText={setBrand}
                placeholder={t('vehicle.form.brandPlaceholderEdit')}
                placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-xl px-3.5 py-2.5 text-metal-900 dark:text-ink-primary font-mono text-sm"
              />
            </View>

            <View className="flex-1">
              <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
                {t('vehicle.form.modelLabel')}
              </Text>
              <TextInput
                value={model}
                onChangeText={setModel}
                placeholder={t('vehicle.form.modelPlaceholderEdit')}
                placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-xl px-3.5 py-2.5 text-metal-900 dark:text-ink-primary font-mono text-sm"
              />
            </View>
          </View>

          {/* License Plate & Displacement */}
          <View className="flex-row gap-3 mb-4">
            <View className="flex-1">
              <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
                {t('vehicle.form.plateLabel')}
              </Text>
              <TextInput
                value={licensePlate}
                onChangeText={setLicensePlate}
                placeholder={t('vehicle.form.platePlaceholder')}
                placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                autoCapitalize="characters"
                className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-xl px-3.5 py-2.5 text-metal-900 dark:text-ink-primary font-mono text-sm"
              />
            </View>

            <View className="flex-1">
              <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
                {t('vehicle.form.displacementLabel')}
              </Text>
              <TextInput
                value={engineDisplacement}
                onChangeText={setEngineDisplacement}
                placeholder={t('vehicle.form.displacementPlaceholderEdit')}
                placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                keyboardType="numeric"
                className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-xl px-3.5 py-2.5 text-metal-900 dark:text-ink-primary font-mono text-sm"
              />
            </View>
          </View>

          {/* Manufacture Date (出廠年月，自動解析年份) */}
          <DatePickerInput
            label={t('vehicle.form.manufactureLabel')}
            mode="month"
            value={manufactureDate}
            onChange={setManufactureDate}
            maximumDate={new Date()}
            placeholder={t('vehicle.form.manufacturePlaceholder')}
            helperText={
              manufactureDate
                ? t('vehicle.form.manufactureHelperFilled', { year: manufactureDate.split('-')[0] })
                : t('vehicle.form.manufactureHelperEmpty')
            }
            containerClassName="mb-4"
          />

          {/* Registration Date (行照原發照日，推算定檢視窗) */}
          <DatePickerInput
            label={t('vehicle.form.registrationLabel')}
            mode="date"
            value={registrationDate}
            onChange={setRegistrationDate}
            maximumDate={new Date()}
            placeholder={t('vehicle.form.registrationPlaceholder')}
            helperText={
              registrationDate
                ? t('vehicle.form.registrationHelperFilled', {
                    month: registrationDate.split('-')[1],
                    day: registrationDate.split('-')[2],
                  })
                : t('vehicle.form.registrationHelperEmpty')
            }
            containerClassName="mb-4"
          />

          {/* Current Mileage */}
          <View className="mb-4">
            <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
              {t('vehicle.form.odometerLabel')}
            </Text>
            <TextInput
              value={currentMileage}
              onChangeText={setCurrentMileage}
              placeholder={t('vehicle.form.odometerPlaceholder')}
              placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
              keyboardType="numeric"
              className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-xl px-3.5 py-2.5 text-metal-900 dark:text-ink-primary font-mono text-sm"
            />
          </View>

          {/* Fuel Type */}
          <View className="mb-4">
            <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-2">
              {t('vehicle.form.fuelTypeLabel')}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-row gap-2">
              {FUEL_TYPES.map((ft) => {
                const isSelected = fuelType === ft;
                return (
                  <TouchableOpacity
                    key={ft}
                    onPress={() => setFuelType(isSelected ? null : ft)}
                    className={`py-2 px-3 rounded-lg border ${
                      isSelected
                        ? 'bg-racing-orange/20 border-racing-orange'
                        : 'bg-metal-100 border-paper-border dark:bg-garage-bg dark:border-garage-border'
                    }`}
                  >
                    <Text
                      className={`text-xs font-mono ${
                        isSelected ? 'text-racing-orange font-bold' : 'text-metal-600 dark:text-ink-muted'
                      }`}
                    >
                      {t(`fuel.types.${ft}` as TranslationKey)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Purchase Date & Price */}
          <View className="flex-row gap-3 mb-6">
            <DatePickerInput
              label={t('vehicle.form.purchaseDateLabel')}
              value={purchaseDate}
              onChange={setPurchaseDate}
              maximumDate={new Date()}
              placeholder={t('vehicle.form.purchaseDatePlaceholder')}
              containerClassName="flex-1"
            />

            <View className="flex-1">
              <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
                {t('vehicle.form.purchasePriceLabel')}
              </Text>
              <TextInput
                value={purchasePrice}
                onChangeText={setPurchasePrice}
                placeholder={t('vehicle.form.purchasePricePlaceholder')}
                placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                keyboardType="numeric"
                className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-xl px-3.5 py-2.5 text-metal-900 dark:text-ink-primary font-mono text-sm"
              />
            </View>
          </View>

          {/* Action Buttons */}
          <View className="flex-row gap-3 mb-3">
            <TouchableOpacity
              onPress={onClose}
              className="flex-1 py-3.5 rounded-full bg-black/[0.04] dark:bg-white/[0.05] border border-paper-border dark:border-garage-border items-center justify-center"
            >
              <Text className="text-metal-700 dark:text-ink-secondary font-mono text-xs">{t('common.actions.cancel')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleUpdate}
              disabled={updateVehicleMutation.isPending}
              className="flex-2 flex-row items-center justify-center rounded-full bg-racing-orange px-6 py-3.5 flex-1"
            >
              {updateVehicleMutation.isPending ? (
                <ActivityIndicator size="small" color="#000" />
              ) : (
                <>
                  <Text className="text-black font-bold font-mono text-xs mr-2">
                    {t('common.actions.save')}
                  </Text>
                  <View className="w-5 h-5 rounded-full bg-black/20 items-center justify-center">
                    <Ionicons name="checkmark" size={12} color="#000" />
                  </View>
                </>
              )}
            </TouchableOpacity>
          </View>

          {/* 刪除愛車危險區塊 (防呆二度確認) */}
          {onDelete && (
            <TouchableOpacity
              onPress={() => {
                onClose();
                onDelete();
              }}
              className="py-3 rounded-full bg-red-500/10 border border-red-500/25 items-center justify-center mb-6 flex-row"
              activeOpacity={0.7}
            >
              <Ionicons name="trash-outline" size={14} color="#ef4444" />
              <Text className="text-racing-red font-mono text-xs font-semibold ml-1.5">
                {t('vehicle.deleteVehicleBtn')}
              </Text>
            </TouchableOpacity>
          )}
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
