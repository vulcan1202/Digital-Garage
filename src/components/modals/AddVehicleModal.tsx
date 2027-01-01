import React, { useState } from 'react';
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
import { useQueryClient } from '@tanstack/react-query';
import { useCreateVehicle } from '../../hooks/queries/useVehicles';
import { queryKeys } from '../../hooks/queries/queryKeys';
import { useKeyboardBottomInset } from '../../hooks/useKeyboardBottomInset';
import { DoubleBezelCard } from '../DoubleBezelCard';
import { PhotoPickerSection, SelectedPhoto } from '../PhotoPickerSection';
import { storageService } from '../../services/storageService';
import { vehicleService } from '../../services/vehicleService';
import { DatePickerInput } from '../common/DatePickerInput';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../hooks/useTheme';

import { VehicleType, FuelType } from '../../types/database';
import type { TranslationKey } from '../../i18n/types';

interface AddVehicleModalProps {
  visible: boolean;
  onClose: () => void;
  onCreated?: (newId: number) => void;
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

export const AddVehicleModal: React.FC<AddVehicleModalProps> = ({
  visible,
  onClose,
  onCreated,
}) => {
  const { t } = useTranslation();
  const { resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType | null>(null);
  const [manufactureDate, setManufactureDate] = useState('');
  const [registrationDate, setRegistrationDate] = useState('');
  const [currentMileage, setCurrentMileage] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [fuelType, setFuelType] = useState<FuelType | null>(null);
  const [engineDisplacement, setEngineDisplacement] = useState('');
  const [licensePlate, setLicensePlate] = useState('');
  const [selectedPhotos, setSelectedPhotos] = useState<SelectedPhoto[]>([]);
  const [isUploadingPhotos, setIsUploadingPhotos] = useState(false);

  const createVehicleMutation = useCreateVehicle();
  const queryClient = useQueryClient();
  const { inset: rawKeyboardInset, onContainerLayout } = useKeyboardBottomInset();
  const androidKeyboardInset = Platform.OS === 'android' ? rawKeyboardInset : 0;

  const resetForm = () => {
    setBrand('');
    setModel('');
    setVehicleType(null);
    setManufactureDate('');
    setRegistrationDate('');
    setCurrentMileage('');
    setPurchaseDate('');
    setPurchasePrice('');
    setFuelType(null);
    setEngineDisplacement('');
    setLicensePlate('');
    setSelectedPhotos([]);
  };

  const handleCreate = async () => {
    if (!brand.trim() || !model.trim()) {
      Alert.alert(t('common.status.error'), t('vehicle.validation.brandRequired'));
      return;
    }

    if (!vehicleType) {
      Alert.alert(t('common.status.error'), t('vehicle.form.selectVehicleType'));
      return;
    }

    const mileageNum = parseInt(currentMileage, 10);
    if (currentMileage && (isNaN(mileageNum) || mileageNum < 0)) {
      Alert.alert(t('common.status.error'), t('vehicle.validation.initialMileageRequired'));
      return;
    }

    // 由出廠日期 (YYYY-MM) 自動解析出廠年份 (Year)
    const derivedYear = manufactureDate.trim()
      ? parseInt(manufactureDate.split('-')[0], 10)
      : null;
    const yearNum = derivedYear && !isNaN(derivedYear) ? derivedYear : null;

    const priceNum = purchasePrice ? parseFloat(purchasePrice) : null;
    if (purchasePrice && (isNaN(priceNum!) || priceNum! < 0)) {
      Alert.alert(t('vehicle.form.addPriceTitle'), t('vehicle.form.addPriceMsg'));
      return;
    }

    const ccNum = engineDisplacement ? parseInt(engineDisplacement, 10) : null;
    if (engineDisplacement && (isNaN(ccNum!) || ccNum! <= 0)) {
      Alert.alert(t('vehicle.form.displacementTitle'), t('vehicle.form.addDisplacementMsg'));
      return;
    }

    try {
      setIsUploadingPhotos(true);
      const created = await createVehicleMutation.mutateAsync({
        brand: brand.trim(),
        model: model.trim(),
        vehicle_type: vehicleType,
        year: yearNum,
        manufacture_date: manufactureDate.trim() ? manufactureDate.trim() : null,
        registration_date: registrationDate.trim() ? registrationDate.trim() : null,
        current_mileage: !isNaN(mileageNum) ? mileageNum : 0,
        initial_mileage: !isNaN(mileageNum) ? mileageNum : 0,
        purchase_date: purchaseDate.trim() ? purchaseDate.trim() : null,
        purchase_price: priceNum,
        fuel_type: fuelType,
        engine_displacement_cc: ccNum,
        license_plate: licensePlate.trim() ? licensePlate.trim() : null,
      });

      // 若有選取相片，上傳至 vehicle-media 並寫入 VehiclePhotos (第一張自動為封面)
      if (selectedPhotos.length > 0) {
        for (let i = 0; i < selectedPhotos.length; i++) {
          try {
            const photo = selectedPhotos[i];
            const uploadResult = await storageService.uploadLocalUri(
              created.id,
              'covers',
              photo.uri
            );
            await vehicleService.addVehiclePhoto(
              created.id,
              uploadResult.publicUrl,
              i === 0, // 第一張設為封面
              i
            );
          } catch (photoErr) {
            console.warn('新增車輛時上傳相片失敗:', photoErr);
          }
        }
        // 上傳相片完畢後重新 invalidate 車庫列表，確保即時呈現封面圖
        await queryClient.invalidateQueries({ queryKey: queryKeys.vehicles });
        await queryClient.invalidateQueries({ queryKey: queryKeys.vehicle(created.id) });
      }

      Alert.alert(
        t('vehicle.form.createSuccessTitle'),
        t('vehicle.form.createSuccessMsg', { brand: created.brand, model: created.model })
      );
      resetForm();
      onClose();
      if (onCreated) {
        onCreated(created.id);
      }
    } catch (err: unknown) {
      let message = err instanceof Error ? err.message : t('vehicle.form.createFailedMsg');
      if (message.includes('vehicle_type') || message.includes('not-null') || message.includes('not null')) {
        message = t('vehicle.form.typeRequiredMsg');
      } else if (message.includes('failed to') || message.includes('SQLSTATE') || message.includes('ERROR:')) {
        message = t('vehicle.form.systemErrorMsg');
      }
      Alert.alert(t('vehicle.form.createFailedTitle'), message);
    } finally {
      setIsUploadingPhotos(false);
    }
  };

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
              FLEET ONBOARDING
            </Text>
            <Text className="text-xl font-bold text-metal-900 dark:text-ink-primary tracking-tight mt-0.5">
              {t('vehicle.form.addHeader')}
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
          {/* Vehicle Type Selector (必填，無預設值) */}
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
                placeholder={t('vehicle.form.brandPlaceholder')}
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
                placeholder={t('vehicle.form.modelPlaceholder')}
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
                placeholder={t('vehicle.form.displacementPlaceholder')}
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
          <View className="flex-row gap-3 mb-4">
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

          {/* Vehicle Photos Picker */}
          <PhotoPickerSection
            photos={selectedPhotos}
            onChangePhotos={setSelectedPhotos}
            maxPhotos={5}
            title={t('vehicle.form.photosTitle')}
            subtitle={t('vehicle.form.photosSubtitle')}
          />

          {/* Action Buttons */}
          <View className="flex-row gap-3 mb-4">
            <TouchableOpacity
              onPress={onClose}
              disabled={createVehicleMutation.isPending || isUploadingPhotos}
              className="flex-1 py-3.5 rounded-full bg-black/[0.04] dark:bg-white/[0.05] border border-paper-border dark:border-garage-border items-center justify-center"
            >
              <Text className="text-metal-700 dark:text-ink-secondary font-mono text-xs">{t('common.actions.cancel')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleCreate}
              disabled={createVehicleMutation.isPending || isUploadingPhotos}
              className="flex-2 flex-row items-center justify-center rounded-full bg-racing-orange px-6 py-3.5 flex-1"
            >
              {createVehicleMutation.isPending || isUploadingPhotos ? (
                <ActivityIndicator size="small" color="#000" />
              ) : (
                <>
                  <Text className="text-black font-bold font-mono text-xs mr-2">
                    {t('common.actions.confirm')}
                  </Text>
                  <View className="w-5 h-5 rounded-full bg-black/20 items-center justify-center">
                    <Ionicons name="checkmark" size={12} color="#000" />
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
