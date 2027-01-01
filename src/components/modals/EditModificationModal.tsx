import { useKeyboardBottomInset } from '../../hooks/useKeyboardBottomInset';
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
import { useUpdateModification } from '../../hooks/queries/useModifications';
import { ModificationCategory, ModificationRow } from '../../types/database';
import type { TranslationKey } from '../../i18n/types';
import { DatePickerInput } from '../common/DatePickerInput';

interface EditModificationModalProps {
  visible: boolean;
  modification: ModificationRow | null;
  onClose: () => void;
}

const MOD_CATEGORIES: ModificationCategory[] = [
  'suspension',
  'braking',
  'engine',
  'exhaust',
  'intake',
  'wheels_tires',
  'exterior',
  'interior',
  'electronics',
  'other',
];

export const EditModificationModal: React.FC<EditModificationModalProps> = ({
  visible,
  modification,
  onClose,
}) => {
  const { t } = useTranslation();
  const { resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const [category, setCategory] = useState<ModificationCategory>('suspension');
  const [itemName, setItemName] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [installDate, setInstallDate] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [installMileage, setInstallMileage] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [installPrice, setInstallPrice] = useState('0');
  const [shopName, setShopName] = useState('');
  const [note, setNote] = useState('');

  const updateModMutation = useUpdateModification();
  const { inset: rawKeyboardInset, onContainerLayout } = useKeyboardBottomInset();
  const androidKeyboardInset = Platform.OS === 'android' ? rawKeyboardInset : 0;

  useEffect(() => {
    if (modification) {
      setCategory(modification.category);
      setItemName(modification.item_name || '');
      setBrand(modification.brand || '');
      setModel(modification.model || '');
      setInstallDate(modification.install_date || '');
      setPurchaseDate(modification.purchase_date || '');
      setInstallMileage(
        modification.install_mileage !== null ? String(modification.install_mileage) : ''
      );
      setPurchasePrice(
        modification.purchase_price !== null ? String(modification.purchase_price) : '0'
      );
      setInstallPrice(
        modification.install_price !== null ? String(modification.install_price) : '0'
      );
      setShopName(modification.shop_name || '');
      setNote(modification.note || '');
    }
  }, [modification]);

  const handleSubmit = async () => {
    if (!modification) return;

    if (!itemName.trim()) {
      Alert.alert(t('modifications.addForm.nameRequiredTitle'), t('modifications.addForm.nameRequiredMsg'));
      return;
    }

    const installMileageNum = installMileage.trim() ? parseInt(installMileage, 10) : null;
    if (installMileage.trim() && (isNaN(installMileageNum!) || installMileageNum! < 0)) {
      Alert.alert(t('modifications.addForm.mileageTitle'), t('modifications.addForm.mileageMsg'));
      return;
    }

    const pPriceNum = purchasePrice.trim() ? parseFloat(purchasePrice) : 0;
    const iPriceNum = installPrice.trim() ? parseFloat(installPrice) : 0;
    if (isNaN(pPriceNum) || pPriceNum < 0 || isNaN(iPriceNum) || iPriceNum < 0) {
      Alert.alert(t('modifications.addForm.priceTitle'), t('modifications.addForm.priceMsg'));
      return;
    }

    try {
      await updateModMutation.mutateAsync({
        id: modification.id,
        data: {
          category,
          item_name: itemName.trim(),
          brand: brand.trim() || null,
          model: model.trim() || null,
          install_date: installDate.trim() || null,
          purchase_date: purchaseDate.trim() || null,
          install_mileage: installMileageNum,
          purchase_price: pPriceNum,
          install_price: iPriceNum,
          shop_name: shopName.trim() || null,
          note: note.trim() || null,
        },
      });

      Alert.alert(
        t('modifications.editForm.successTitle'),
        t('modifications.editForm.successMsg', { name: itemName.trim() })
      );
      onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('modifications.editForm.failedMsg');
      Alert.alert(t('modifications.editForm.failedTitle'), message);
    }
  };

  if (!modification) return null;

  const modalBody = (
    <View className="flex-1 bg-black/80 justify-end" style={{ paddingBottom: androidKeyboardInset }} onLayout={onContainerLayout}>
      <View className="bg-paper-card dark:bg-garage-card rounded-t-3xl border-t border-paper-border dark:border-garage-border p-6 max-h-[88%] flex-1 justify-between">
            {/* Modal Header */}
            <View className="flex-row items-center justify-between pb-4 border-b border-paper-border dark:border-garage-border">
              <View>
                <Text className="text-[10px] font-mono tracking-[0.2em] text-purple-400 uppercase font-bold">
                  PERFORMANCE UPGRADE · EDIT
                </Text>
                <Text className="text-xl font-bold text-metal-900 dark:text-ink-primary tracking-tight mt-0.5">
                  {t('modifications.editForm.header')}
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
              {/* 改裝品名稱 (必填) */}
              <View className="mb-4">
                <Text className="text-xs font-mono text-metal-700 dark:text-ink-secondary uppercase mb-1.5">
                  {t('modifications.editForm.itemNameLabel')}
                </Text>
                <TextInput
                  value={itemName}
                  onChangeText={setItemName}
                  placeholder={t('modifications.editForm.itemNamePlaceholder')}
                  placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                  className="bg-metal-100 dark:bg-black/50 border border-paper-border dark:border-garage-border rounded-xl px-4 py-3 text-metal-900 dark:text-ink-primary font-medium"
                />
              </View>

              {/* 改裝分類 (Category) */}
              <View className="mb-4">
                <Text className="text-xs font-mono text-metal-700 dark:text-ink-secondary uppercase mb-2">
                  {t('modifications.editForm.categoryLabel')}
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-row">
                  {MOD_CATEGORIES.map((c) => {
                    const isSelected = category === c;
                    return (
                      <TouchableOpacity
                        key={c}
                        onPress={() => setCategory(c)}
                        className={`mr-2 px-3 py-1.5 rounded-lg border ${
                          isSelected
                            ? 'bg-purple-500/20 border-purple-500/60'
                            : 'bg-black/[0.04] dark:bg-white/[0.05] border-paper-border dark:border-garage-border'
                        }`}
                      >
                        <Text
                          className={`text-xs font-mono ${
                            isSelected ? 'text-purple-400 font-bold' : 'text-metal-600 dark:text-ink-muted'
                          }`}
                        >
                          {t(`modifications.categories.${c}` as TranslationKey)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              {/* 品牌與型號 (Brand & Model) */}
              <View className="flex-row gap-3 mb-4">
                <View className="flex-1">
                  <Text className="text-xs font-mono text-metal-700 dark:text-ink-secondary uppercase mb-1.5">
                    {t('modifications.editForm.brandLabel')}
                  </Text>
                  <TextInput
                    value={brand}
                    onChangeText={setBrand}
                    placeholder={t('modifications.editForm.brandPlaceholder')}
                    placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                    className="bg-metal-100 dark:bg-black/50 border border-paper-border dark:border-garage-border rounded-xl px-4 py-3 text-metal-900 dark:text-ink-primary font-medium"
                  />
                </View>
                <View className="flex-1">
                  <Text className="text-xs font-mono text-metal-700 dark:text-ink-secondary uppercase mb-1.5">
                    {t('modifications.editForm.modelLabel')}
                  </Text>
                  <TextInput
                    value={model}
                    onChangeText={setModel}
                    placeholder={t('modifications.editForm.modelPlaceholder')}
                    placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                    className="bg-metal-100 dark:bg-black/50 border border-paper-border dark:border-garage-border rounded-xl px-4 py-3 text-metal-900 dark:text-ink-primary font-medium"
                  />
                </View>
              </View>

              {/* 安裝日與購買日 (Install & Purchase Date) */}
              <View className="flex-row gap-3 mb-4">
                <DatePickerInput
                  label={t('modifications.editForm.installDateLabel')}
                  value={installDate}
                  onChange={setInstallDate}
                  maximumDate={new Date()}
                  containerClassName="flex-1"
                />
                <DatePickerInput
                  label={t('modifications.editForm.purchaseDateLabel')}
                  value={purchaseDate}
                  onChange={setPurchaseDate}
                  maximumDate={new Date()}
                  containerClassName="flex-1"
                />
              </View>

              {/* 安裝時里程 */}
              <View className="mb-4">
                <Text className="text-xs font-mono text-metal-700 dark:text-ink-secondary uppercase mb-1.5">
                  {t('modifications.editForm.installMileageLabel')}
                </Text>
                <TextInput
                  value={installMileage}
                  onChangeText={setInstallMileage}
                  keyboardType="numeric"
                  placeholder={t('modifications.editForm.installMileagePlaceholder')}
                  placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                  className="bg-metal-100 dark:bg-black/50 border border-paper-border dark:border-garage-border rounded-xl px-4 py-3 text-metal-900 dark:text-ink-primary font-mono"
                />
              </View>

              {/* 購買金額與安裝工資 */}
              <View className="flex-row gap-3 mb-4">
                <View className="flex-1">
                  <Text className="text-xs font-mono text-metal-700 dark:text-ink-secondary uppercase mb-1.5">
                    {t('modifications.editForm.purchasePriceLabel')}
                  </Text>
                  <TextInput
                    value={purchasePrice}
                    onChangeText={setPurchasePrice}
                    keyboardType="numeric"
                    placeholder="0"
                    placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                    className="bg-metal-100 dark:bg-black/50 border border-paper-border dark:border-garage-border rounded-xl px-4 py-3 text-metal-900 dark:text-ink-primary font-mono"
                  />
                </View>
                <View className="flex-1">
                  <Text className="text-xs font-mono text-metal-700 dark:text-ink-secondary uppercase mb-1.5">
                    {t('modifications.editForm.installPriceLabel')}
                  </Text>
                  <TextInput
                    value={installPrice}
                    onChangeText={setInstallPrice}
                    keyboardType="numeric"
                    placeholder="0"
                    placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                    className="bg-metal-100 dark:bg-black/50 border border-paper-border dark:border-garage-border rounded-xl px-4 py-3 text-metal-900 dark:text-ink-primary font-mono"
                  />
                </View>
              </View>

              {/* 店家名稱 */}
              <View className="mb-4">
                <Text className="text-xs font-mono text-metal-700 dark:text-ink-secondary uppercase mb-1.5">
                  {t('modifications.editForm.shopLabel')}
                </Text>
                <TextInput
                  value={shopName}
                  onChangeText={setShopName}
                  placeholder={t('modifications.editForm.shopPlaceholder')}
                  placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                  className="bg-metal-100 dark:bg-black/50 border border-paper-border dark:border-garage-border rounded-xl px-4 py-3 text-metal-900 dark:text-ink-primary font-medium"
                />
              </View>

              {/* 備註 (Notes) */}
              <View className="mb-6">
                <Text className="text-xs font-mono text-metal-700 dark:text-ink-secondary uppercase mb-1.5">
                  {t('modifications.editForm.noteLabel')}
                </Text>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  multiline
                  numberOfLines={3}
                  placeholder={t('modifications.editForm.notePlaceholder')}
                  placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                  textAlignVertical="top"
                  className="bg-metal-100 dark:bg-black/50 border border-paper-border dark:border-garage-border rounded-xl px-4 py-3 text-metal-900 dark:text-ink-primary font-medium min-h-[75px]"
                />
              </View>

              {/* 儲存按鈕 */}
              <TouchableOpacity
                onPress={handleSubmit}
                disabled={updateModMutation.isPending}
                className="bg-purple-600 rounded-xl py-4 items-center mb-8"
              >
                {updateModMutation.isPending ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text className="text-ink-primary font-mono font-bold text-sm tracking-wider uppercase">
                    {t('modifications.editForm.submitBtn')}
                  </Text>
                )}
              </TouchableOpacity>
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
