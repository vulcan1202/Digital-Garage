import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  LayoutAnimation,
  LayoutChangeEvent,
  Platform,
  UIManager,
} from 'react-native';

// Android 舊架構（Paper）開啟實驗性 LayoutAnimation 支援；新架構（Fabric）已原生支援，無須調用以避免警告
const isFabric = typeof globalThis !== 'undefined' && 'nativeFabricUIManager' in globalThis;
if (Platform.OS === 'android' && !isFabric && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type KeyboardBottomInsetResult = {
  inset: number;
  onContainerLayout: (event: LayoutChangeEvent) => void;
};

/**
 * Android 專屬鍵盤底部避讓 Inset Hook
 * 解決 React Native 原生 <Modal> 在 Android 上為獨立 Dialog Window，無法繼承主 Activity adjustResize 的問題。
 *
 * 部分環境（例如 Expo Go）仍會由系統 adjustResize 先縮小 Modal 容器，
 * 因此需以容器實際高度變化判斷系統已消耗的鍵盤空間，避免重複補償。
 */
export function useKeyboardBottomInset(): KeyboardBottomInsetResult {
  const [bottomInset, setBottomInset] = useState(0);
  const bottomInsetRef = useRef(0);
  const keyboardHeightRef = useRef(0);
  const containerHeightRef = useRef(0);
  const baselineHeightRef = useRef(0);
  const containerWidthRef = useRef(0);
  const consumedHeightRef = useRef(0);

  const applyInset = useCallback((nextInset: number, animate: boolean) => {
    const safeInset = Math.max(0, nextInset);
    if (bottomInsetRef.current === safeInset) {
      return;
    }
    if (animate) {
      try {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      } catch {
        // Fallback safely if animation fails
      }
    }
    bottomInsetRef.current = safeInset;
    setBottomInset(safeInset);
  }, []);

  const recomputeInset = useCallback(
    (animate: boolean) => {
      const keyboardHeight = keyboardHeightRef.current;
      if (keyboardHeight <= 0) {
        consumedHeightRef.current = 0;
        applyInset(0, animate);
        return;
      }

      const baselineHeight = baselineHeightRef.current;
      const containerHeight = containerHeightRef.current;
      if (baselineHeight > 0 && containerHeight > 0 && containerHeight < baselineHeight) {
        // 保留本次鍵盤週期內系統已縮小的最大高度，避免鍵盤收起過程中
        // 容器先長回原高度（keyboardDidHide 尚未抵達）而誤加回 padding。
        consumedHeightRef.current = Math.max(
          consumedHeightRef.current,
          baselineHeight - containerHeight
        );
      }
      applyInset(keyboardHeight - consumedHeightRef.current, animate);
    },
    [applyInset]
  );

  const onContainerLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;

      if (width !== containerWidthRef.current) {
        containerWidthRef.current = width;
        baselineHeightRef.current = height;
        consumedHeightRef.current = 0;
      } else if (keyboardHeightRef.current === 0) {
        // 鍵盤關閉期間保留最大高度，避免鍵盤事件尚未抵達前系統先縮小容器時，
        // 誤把縮小後的高度當成基準高度。
        baselineHeightRef.current = Math.max(baselineHeightRef.current, height);
      } else if (height > baselineHeightRef.current) {
        baselineHeightRef.current = height;
      }

      containerHeightRef.current = height;
      recomputeInset(false);
    },
    [recomputeInset]
  );

  useEffect(() => {
    // 依雙軌定案原則：iOS 維持 KeyboardAvoidingView('padding')，僅 Android 需此動態補償
    if (Platform.OS !== 'android') {
      return;
    }

    const showSub = Keyboard.addListener('keyboardDidShow', (e) => {
      keyboardHeightRef.current = e.endCoordinates.height;
      recomputeInset(true);
    });

    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      keyboardHeightRef.current = 0;
      recomputeInset(true);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [recomputeInset]);

  return { inset: bottomInset, onContainerLayout };
}
