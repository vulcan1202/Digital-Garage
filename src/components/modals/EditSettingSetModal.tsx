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
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../hooks/useTheme';
import { useKeyboardBottomInset } from '../../hooks/useKeyboardBottomInset';
import { useUpdateSettingSet } from '../../hooks/queries/useModifications';
import { ModificationSettingSetRow, ModificationSettingRow } from '../../types/database';
import { DatePickerInput } from '../common/DatePickerInput';

interface EditSettingSetModalProps {
  visible: boolean;
  modificationId: number;
  settingSet: (ModificationSettingSetRow & { settings: ModificationSettingRow[] }) | null;
  onClose: () => void;
}

interface SettingParamInput {
  name: string;
  value: string;
  unit: string;
}

export const EditSettingSetModal: React.FC<EditSettingSetModalProps> = ({
  visible,
  modificationId,
  settingSet,
  onClose,
}) => {
  const { t } = useTranslation();
  const { resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const [name, setName] = useState('');
  const [recordedDate, setRecordedDate] = useState('');
  const [mileage, setMileage] = useState('');
  const [note, setNote] = useState('');
  const [params, setParams] = useState<SettingParamInput[]>([]);

  const updateMutation = useUpdateSettingSet();
  const { inset: rawKeyboardInset, onContainerLayout } = useKeyboardBottomInset();
  const androidKeyboardInset = Platform.OS === 'android' ? rawKeyboardInset : 0;

  useEffect(() => {
    if (settingSet) {
      setName(settingSet.name || '');
      setRecordedDate(settingSet.recorded_date || '');
      setMileage(settingSet.mileage !== null && settingSet.mileage !== undefined ? String(settingSet.mileage) : '');
      setNote(settingSet.note || '');
      setParams(
        settingSet.settings?.map((s) => ({
          name: s.setting_name,
          value: s.setting_value,
          unit: s.unit || '',
        })) || []
      );
    }
  }, [settingSet, visible]);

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

  const handleSubmit = async () => {
    if (!settingSet) return;

    if (!name.trim()) {
      Alert.alert(t('modifications.settingForm.nameRequiredTitle'), t('modifications.settingForm.nameRequiredMsg'));
      return;
    }

    const mileageNum = mileage.trim() ? parseInt(mileage.trim(), 10) : null;
    if (mileage.trim() && (isNaN(mileageNum!) || mileageNum! < 0)) {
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
      await updateMutation.mutateAsync({
        modificationId,
        setId: settingSet.id,
        setData: {
          name: name.trim(),
          recorded_date: recordedDate.trim() || new Date().toISOString().split('T')[0],
          mileage: mileageNum,
          note: note.trim() || null,
        },
        settings: validParams,
      });

      Alert.alert(
        t('modifications.settingForm.updateSuccessTitle'),
        t('modifications.settingForm.updateSuccessMsg', { name: name.trim() })
      );
      onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('modifications.settingForm.updateFailedMsg');
      Alert.alert(t('modifications.settingForm.updateFailedTitle'), message);
    }
  };

  if (!settingSet) return null;

  const modalBody = (
    <View
      className="flex-1 bg-black/80 justify-end"
      style={{ paddingBottom: androidKeyboardInset }}
      onLayout={onContainerLayout}
    >
      <View className="bg-paper-card dark:bg-garage-card rounded-t-3xl border-t border-paper-border dark:border-garage-border p-6 max-h-[90%]">
        {/* Modal Header */}
        <View className="flex-row items-center justify-between pb-4 border-b border-paper-border dark:border-garage-border">
          <View>
            <Text className="text-[10px] font-mono tracking-[0.2em] text-racing-blue uppercase font-bold">
              PROFILE CONFIGURATION
            </Text>
            <Text className="text-xl font-bold text-metal-900 dark:text-ink-primary tracking-tight mt-0.5">
              {t('modifications.settingForm.editTitle')}
            </Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
            className="w-8 h-8 rounded-full bg-black/[0.05] dark:bg-white/10 items-center justify-center"
          >
            <Ionicons name="close" size={18} color={isDark ? '#fff' : '#18181b'} />
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} className="mt-4">
          {/* 設定組名稱 */}
          <View className="mb-4">
            <Text className="text-xs font-mono text-metal-700 dark:text-ink-secondary mb-1.5 uppercase">
              {t('modifications.settingForm.nameLabelEdit')}
            </Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={t('modifications.settingForm.namePlaceholderEdit')}
              placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
              className="bg-metal-100 dark:bg-black/50 border border-paper-border dark:border-garage-border rounded-xl px-4 py-3 text-metal-900 dark:text-ink-primary font-mono text-sm"
            />
          </View>

          {/* 紀錄日期與里程 */}
          <View className="flex-row gap-3 mb-4">
            <DatePickerInput
              label={t('modifications.settingForm.recordedDateLabelEdit')}
              required
              value={recordedDate}
              onChange={setRecordedDate}
              maximumDate={new Date()}
              containerClassName="flex-1"
            />

            <View className="flex-1">
              <Text className="text-xs font-mono text-metal-700 dark:text-ink-secondary mb-1.5 uppercase">
                {t('modifications.settingForm.mileageLabelEdit')}
              </Text>
              <TextInput
                value={mileage}
                onChangeText={setMileage}
                keyboardType="numeric"
                placeholder={t('modifications.settingForm.mileagePlaceholderEdit')}
                placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                className="bg-metal-100 dark:bg-black/50 border border-paper-border dark:border-garage-border rounded-xl px-4 py-3 text-metal-900 dark:text-ink-primary font-mono text-sm"
              />
            </View>
          </View>

          {/* 備忘說明 */}
          <View className="mb-5">
            <Text className="text-xs font-mono text-metal-700 dark:text-ink-secondary mb-1.5 uppercase">
              {t('modifications.settingForm.noteLabelEdit')}
            </Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder={t('modifications.settingForm.notePlaceholderEdit')}
              placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
              multiline
              numberOfLines={2}
              className="bg-metal-100 dark:bg-black/50 border border-paper-border dark:border-garage-border rounded-xl px-4 py-3 text-metal-900 dark:text-ink-primary font-mono text-sm h-20 text-top"
            />
          </View>

          {/* 細項參數清單 */}
          <View className="mb-6">
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-xs font-mono tracking-wider text-metal-700 dark:text-ink-secondary uppercase">
                {t('modifications.settingForm.paramsHeaderEdit', { count: params.length })}
              </Text>
              <TouchableOpacity
                onPress={handleAddParam}
                className="flex-row items-center bg-black/[0.05] dark:bg-white/10 px-2.5 py-1 rounded-full border border-black/10 dark:border-garage-borderHighlight"
              >
                <Ionicons name="add" size={13} color={isDark ? '#fff' : '#52525b'} />
                <Text className="text-[11px] font-mono text-metal-900 dark:text-ink-primary ml-1 font-semibold">
                  {t('modifications.settingForm.addParamEdit')}
                </Text>
              </TouchableOpacity>
            </View>

            {params.map((item, idx) => (
              <View
                key={idx}
                className="flex-row items-center gap-2 mb-2 bg-metal-100 dark:bg-garage-card/60 p-2.5 rounded-xl border border-paper-border dark:border-garage-border"
              >
                <TextInput
                  value={item.name}
                  onChangeText={(v) => handleUpdateParam(idx, 'name', v)}
                  placeholder={t('modifications.settingForm.paramNamePlaceholderEdit')}
                  placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                  className="flex-[2] bg-white dark:bg-black/40 border border-paper-border dark:border-garage-border rounded-lg px-2.5 py-2 text-metal-900 dark:text-ink-primary font-mono text-xs"
                />
                <TextInput
                  value={item.value}
                  onChangeText={(v) => handleUpdateParam(idx, 'value', v)}
                  placeholder={t('modifications.settingForm.paramValuePlaceholderEdit')}
                  placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                  className="flex-[1.5] bg-white dark:bg-black/40 border border-paper-border dark:border-garage-border rounded-lg px-2.5 py-2 text-racing-orange font-mono text-xs font-bold"
                />
                <TextInput
                  value={item.unit}
                  onChangeText={(v) => handleUpdateParam(idx, 'unit', v)}
                  placeholder={t('modifications.settingForm.paramUnitPlaceholder')}
                  placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                  className="flex-[1] bg-white dark:bg-black/40 border border-paper-border dark:border-garage-border rounded-lg px-2 py-2 text-metal-700 dark:text-ink-secondary font-mono text-xs"
                />
                <TouchableOpacity
                  onPress={() => handleRemoveParam(idx)}
                  className="w-7 h-7 rounded-lg bg-red-500/20 items-center justify-center"
                >
                  <Ionicons name="trash-outline" size={14} color="#ef4444" />
                </TouchableOpacity>
              </View>
            ))}
          </View>

          {/* 儲存送出按鈕 */}
          <TouchableOpacity
            onPress={handleSubmit}
            disabled={updateMutation.isPending}
            className="bg-racing-blue py-3.5 rounded-xl items-center mb-8 flex-row justify-center"
          >
            {updateMutation.isPending ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <>
                <Ionicons name="checkmark-circle-outline" size={18} color="#fff" />
                <Text className="text-ink-primary font-mono font-bold text-sm ml-2">
                  {t('modifications.settingForm.submitEdit')}
                </Text>
              </>
            )}
          </TouchableOpacity>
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
