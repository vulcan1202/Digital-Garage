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
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../hooks/useTheme';
import { useKeyboardBottomInset } from '../../hooks/useKeyboardBottomInset';
import { useCreateSettingSet } from '../../hooks/queries/useModifications';
import { DatePickerInput } from '../common/DatePickerInput';

interface AddSettingSetModalProps {
  visible: boolean;
  modificationId: number;
  currentVehicleMileage?: number;
  onClose: () => void;
}

interface SettingParamInput {
  name: string;
  value: string;
  unit: string;
}

export const AddSettingSetModal: React.FC<AddSettingSetModalProps> = ({
  visible,
  modificationId,
  currentVehicleMileage,
  onClose,
}) => {
  const { t } = useTranslation();
  const { resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const today = new Date().toISOString().split('T')[0];
  const [name, setName] = useState('');
  const [recordedDate, setRecordedDate] = useState(today);
  const [mileage, setMileage] = useState(
    currentVehicleMileage ? String(currentVehicleMileage) : ''
  );
  const [note, setNote] = useState('');
  const [isCurrent, setIsCurrent] = useState(true);

  const makeDefaultParams = (): SettingParamInput[] => [
    {
      name: t('modifications.settingForm.defaultRebound'),
      value: '9',
      unit: t('modifications.settingForm.defaultUnit'),
    },
    {
      name: t('modifications.settingForm.defaultCompression'),
      value: '6',
      unit: t('modifications.settingForm.defaultUnit'),
    },
  ];

  // 通用調校參數 (Generic Parameters)
  const [params, setParams] = useState<SettingParamInput[]>(makeDefaultParams);

  const createSettingSetMutation = useCreateSettingSet();
  const { inset: rawKeyboardInset, onContainerLayout } = useKeyboardBottomInset();
  const androidKeyboardInset = Platform.OS === 'android' ? rawKeyboardInset : 0;

  const handleAddParam = () => {
    setParams([...params, { name: '', value: '', unit: '' }]);
  };

  const handleRemoveParam = (index: number) => {
    setParams(params.filter((_, i) => i !== index));
  };

  const handleUpdateParam = (index: number, field: keyof SettingParamInput, val: string) => {
    const updated = [...params];
    updated[index][field] = val;
    setParams(updated);
  };

  const resetForm = () => {
    setName('');
    setRecordedDate(today);
    setMileage(currentVehicleMileage ? String(currentVehicleMileage) : '');
    setNote('');
    setIsCurrent(true);
    setParams(makeDefaultParams());
  };

  const handleSubmit = async () => {
    if (!name.trim()) {
      Alert.alert(t('modifications.settingForm.nameRequiredTitle'), t('modifications.settingForm.nameRequiredMsg'));
      return;
    }

    const mileageNum = mileage ? parseInt(mileage, 10) : null;
    if (mileage && (isNaN(mileageNum!) || mileageNum! < 0)) {
      Alert.alert(t('modifications.settingForm.mileageTitle'), t('modifications.settingForm.mileageMsg'));
      return;
    }

    const validParams = params
      .filter((p) => p.name.trim() && p.value.trim())
      .map((p) => ({
        setting_name: p.name.trim(),
        setting_value: p.value.trim(),
        unit: p.unit.trim() || null,
      }));

    try {
      await createSettingSetMutation.mutateAsync({
        modificationId,
        setData: {
          name: name.trim(),
          recorded_date: recordedDate.trim() || today,
          mileage: mileageNum,
          note: note.trim() || null,
          is_current: isCurrent,
        },
        settings: validParams,
      });

      Alert.alert(
        t('modifications.settingForm.addSuccessTitle'),
        t('modifications.settingForm.addSuccessMsg', { name: name.trim() })
      );
      resetForm();
      onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('modifications.settingForm.addFailedMsg');
      Alert.alert(t('modifications.settingForm.addFailedTitle'), message);
    }
  };

  const modalBody = (
    <View className="flex-1 bg-black/80 justify-end" style={{ paddingBottom: androidKeyboardInset }} onLayout={onContainerLayout}>
      <View className="bg-paper-card dark:bg-garage-card rounded-t-3xl border-t border-paper-border dark:border-garage-border p-6 max-h-[88%] flex-1 justify-between">
            {/* Modal Header */}
            <View className="flex-row items-center justify-between pb-4 border-b border-paper-border dark:border-garage-border">
              <View>
                <Text className="text-[10px] font-mono tracking-[0.2em] text-racing-orange uppercase font-bold">
                  VERSION PROFILE
                </Text>
                <Text className="text-xl font-bold text-metal-900 dark:text-ink-primary tracking-tight mt-0.5">
                  {t('modifications.settingForm.addTitle')}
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
              {/* Profile Name */}
              <View className="mb-4">
                <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
                  {t('modifications.settingForm.nameLabel')}
                </Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder={t('modifications.settingForm.namePlaceholderAdd')}
                  placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                  className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-xl px-3.5 py-2.5 text-metal-900 dark:text-ink-primary font-mono text-sm"
                />
              </View>

              {/* Recorded Date & Mileage (嚴格區分 recorded_date 調校記錄日) */}
              <View className="flex-row gap-3 mb-4">
                <DatePickerInput
                  label={t('modifications.settingForm.recordedDateLabel')}
                  value={recordedDate}
                  onChange={setRecordedDate}
                  maximumDate={new Date()}
                  containerClassName="flex-1"
                />

                <View className="flex-1">
                  <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
                    {t('modifications.settingForm.mileageLabel')}
                  </Text>
                  <TextInput
                    value={mileage}
                    onChangeText={setMileage}
                    placeholder={t('modifications.settingForm.mileagePlaceholder')}
                    placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                    keyboardType="numeric"
                    className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-xl px-3.5 py-2.5 text-metal-900 dark:text-ink-primary font-mono text-sm"
                  />
                </View>
              </View>

              {/* is_current Checkbox Switch */}
              <TouchableOpacity
                onPress={() => setIsCurrent(!isCurrent)}
                activeOpacity={0.8}
                className="flex-row items-center bg-metal-100 dark:bg-garage-bg p-3 rounded-xl border border-paper-border dark:border-garage-border mb-4"
              >
                <View
                  className={`w-5 h-5 rounded-md items-center justify-center border mr-2.5 ${
                    isCurrent ? 'bg-racing-orange border-racing-orange' : 'border-metal-300 dark:border-garage-borderHighlight'
                  }`}
                >
                  {isCurrent && <Ionicons name="checkmark" size={14} color="#000" />}
                </View>
                <Text className="text-metal-900 dark:text-ink-primary font-mono text-xs">
                  {t('modifications.settingForm.activeProfile')}
                </Text>
              </TouchableOpacity>

              {/* 通用調校參數 (Generic ModificationSettings) */}
              <View className="mb-4">
                <View className="flex-row items-center justify-between mb-2">
                  <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider">
                    {t('modifications.settingForm.paramsHeader')}
                  </Text>
                  <TouchableOpacity
                    onPress={handleAddParam}
                    className="flex-row items-center px-2 py-0.5 bg-black/[0.05] dark:bg-white/10 rounded"
                  >
                    <Ionicons name="add" size={12} color="#ff6b00" />
                    <Text className="text-[10px] font-mono text-racing-orange ml-1">{t('modifications.settingForm.addParam')}</Text>
                  </TouchableOpacity>
                </View>

                {params.map((p, idx) => (
                  <View key={idx} className="flex-row gap-2 mb-2 items-center">
                    <TextInput
                      value={p.name}
                      onChangeText={(val) => handleUpdateParam(idx, 'name', val)}
                      placeholder={t('modifications.settingForm.paramNamePlaceholder')}
                      placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                      className="flex-3 bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-lg px-2.5 py-2 text-metal-900 dark:text-ink-primary font-mono text-xs"
                    />
                    <TextInput
                      value={p.value}
                      onChangeText={(val) => handleUpdateParam(idx, 'value', val)}
                      placeholder={t('modifications.settingForm.paramValuePlaceholder')}
                      placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                      className="flex-2 bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-lg px-2.5 py-2 text-racing-orange font-mono text-xs"
                    />
                    <TextInput
                      value={p.unit}
                      onChangeText={(val) => handleUpdateParam(idx, 'unit', val)}
                      placeholder={t('modifications.settingForm.paramUnitPlaceholder')}
                      placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                      className="flex-1 bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-lg px-2 py-2 text-metal-600 dark:text-ink-muted font-mono text-xs"
                    />
                    <TouchableOpacity
                      onPress={() => handleRemoveParam(idx)}
                      className="w-7 h-7 rounded bg-red-500/10 items-center justify-center border border-red-500/30"
                    >
                      <Ionicons name="trash-outline" size={14} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>

              {/* Note */}
              <View className="mb-6">
                <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
                  {t('modifications.settingForm.noteLabel')}
                </Text>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder={t('modifications.settingForm.notePlaceholder')}
                  placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                  multiline
                  numberOfLines={2}
                  className="bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-xl p-3 text-metal-900 dark:text-ink-primary font-mono text-sm"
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
                  disabled={createSettingSetMutation.isPending}
                  className="flex-2 flex-row items-center justify-center rounded-full bg-racing-orange px-6 py-3.5 flex-1"
                >
                  {createSettingSetMutation.isPending ? (
                    <ActivityIndicator size="small" color="#000" />
                  ) : (
                    <>
                      <Text className="text-black font-bold font-mono text-xs mr-2">
                        {t('modifications.settingForm.submitAdd')}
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
