import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../hooks/useTheme';
import {
  pickImagesFromLibrary,
  takePhotoWithCamera,
  OptimizedImageResult,
} from '../utils/imageOptimizer';

export interface SelectedPhoto {
  uri: string;
  width?: number;
  height?: number;
}

interface PhotoPickerSectionProps {
  photos: SelectedPhoto[];
  onChangePhotos: (photos: SelectedPhoto[]) => void;
  maxPhotos?: number;
  title?: string;
  subtitle?: string;
  allowCamera?: boolean;
  allowGallery?: boolean;
}

/**
 * 模組化相片選取器 (支援相機拍攝、相簿多選、本機壓縮、暫存預覽與刪除)
 */
export const PhotoPickerSection: React.FC<PhotoPickerSectionProps> = ({
  photos,
  onChangePhotos,
  maxPhotos = 5,
  title,
  subtitle,
  allowCamera = true,
  allowGallery = true,
}) => {
  const { t } = useTranslation();
  const { resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const displayTitle = title ?? t('common.photoPicker.title');
  const displaySubtitle = subtitle ?? t('common.photoPicker.subtitle');

  const [isProcessing, setIsProcessing] = useState(false);

  const handlePickLibrary = async () => {
    if (photos.length >= maxPhotos) {
      Alert.alert(t('common.photoPicker.limitTitle'), t('common.photoPicker.limitMessage', { max: maxPhotos }));
      return;
    }

    try {
      setIsProcessing(true);
      const remainingSlots = maxPhotos - photos.length;
      const selected = await pickImagesFromLibrary({
        allowsMultipleSelection: remainingSlots > 1,
        selectionLimit: remainingSlots,
      });

      if (selected.length > 0) {
        onChangePhotos([...photos, ...selected]);
      }
    } catch (error: any) {
      Alert.alert(t('common.photoPicker.pickFailedTitle'), error?.message || t('common.photoPicker.pickFailedMessage'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleTakePhoto = async () => {
    if (photos.length >= maxPhotos) {
      Alert.alert(t('common.photoPicker.limitTitle'), t('common.photoPicker.limitMessage', { max: maxPhotos }));
      return;
    }

    try {
      setIsProcessing(true);
      const photo = await takePhotoWithCamera();
      if (photo) {
        onChangePhotos([...photos, photo]);
      }
    } catch (error: any) {
      Alert.alert(t('common.photoPicker.cameraFailedTitle'), error?.message || t('common.photoPicker.cameraFailedMessage'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRemovePhoto = (index: number) => {
    const updated = [...photos];
    updated.splice(index, 1);
    onChangePhotos(updated);
  };

  return (
    <View className="mb-4">
      <View className="flex-row items-center justify-between mb-1">
        <Text className="text-metal-700 dark:text-ink-secondary text-xs font-bold tracking-wider uppercase">
          {displayTitle} ({photos.length}/{maxPhotos})
        </Text>
        {isProcessing && (
          <View className="flex-row items-center">
            <ActivityIndicator size="small" color="#FF6B00" />
            <Text className="text-racing-orange text-xs ml-1 font-mono">{t('common.photoPicker.processing')}</Text>
          </View>
        )}
      </View>
      <Text className="text-metal-500 dark:text-ink-faint text-[11px] mb-2.5">{displaySubtitle}</Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-row py-1">
        {/* 操作按鈕 (拍照 / 相簿) */}
        {photos.length < maxPhotos && (
          <View className="flex-row space-x-2 mr-2">
            {allowCamera && (
              <TouchableOpacity
                onPress={handleTakePhoto}
                disabled={isProcessing}
                className="w-20 h-20 rounded-xl border border-dashed border-black/10 dark:border-garage-borderHighlight bg-black/[0.04] dark:bg-white/[0.05] items-center justify-center active:bg-black/10 dark:active:bg-white/[0.10]"
              >
                <Ionicons name="camera-outline" size={22} color={isDark ? '#a1a1aa' : '#52525b'} />
                <Text className="text-metal-600 dark:text-ink-muted text-[10px] mt-1 font-bold">{t('common.photoPicker.camera')}</Text>
              </TouchableOpacity>
            )}

            {allowGallery && (
              <TouchableOpacity
                onPress={handlePickLibrary}
                disabled={isProcessing}
                className="w-20 h-20 rounded-xl border border-dashed border-black/10 dark:border-garage-borderHighlight bg-black/[0.04] dark:bg-white/[0.05] items-center justify-center active:bg-black/10 dark:active:bg-white/[0.10]"
              >
                <Ionicons name="images-outline" size={22} color={isDark ? '#a1a1aa' : '#52525b'} />
                <Text className="text-metal-600 dark:text-ink-muted text-[10px] mt-1 font-bold">{t('common.photoPicker.gallery')}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* 已選相片預覽列表 */}
        {photos.map((item, index) => (
          <View
            key={index}
            className="w-20 h-20 rounded-xl overflow-hidden mr-2.5 relative border border-paper-border dark:border-garage-border bg-metal-200 dark:bg-black/40"
          >
            <Image
              source={{ uri: item.uri }}
              className="w-full h-full"
              resizeMode="cover"
            />
            {/* 標記第 1 張 (若為封面用途) */}
            {index === 0 && (
              <View className="absolute bottom-0 inset-x-0 bg-black/70 py-0.5 items-center">
                <Text className="text-[9px] text-racing-orange font-bold">{t('common.photoPicker.firstPhoto')}</Text>
              </View>
            )}
            {/* 移除按鈕 */}
            <TouchableOpacity
              onPress={() => handleRemovePhoto(index)}
              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 items-center justify-center border border-garage-borderHighlight"
            >
              <Ionicons name="close" size={12} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>
    </View>
  );
};
