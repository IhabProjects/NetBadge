import * as Haptics from 'expo-haptics';
import { ActionSheetIOS, Alert, Platform } from 'react-native';

import { color, font } from './index';

export const isIOS = Platform.OS === 'ios';
export const isAndroid = Platform.OS === 'android';

/**
 * iOS 26 moved UINavigationItem search into the bottom toolbar.
 * Older iOS (and most simulators) still stack it under the large title.
 * Never treat "iOS" as enough — the overlap only exists on 26+.
 */
export const iosBottomSearch = isIOS && parseFloat(String(Platform.Version)) >= 26;

/** Native-stack header styled to the Brand Lock. Large titles on iOS, standard app bar on Android. */
export const stackHeader = {
  headerTintColor: color.accent,
  headerStyle: { backgroundColor: color.bg },
  headerLargeStyle: { backgroundColor: color.bg },
  headerShadowVisible: false,
  headerLargeTitleShadowVisible: false,
  headerTitleStyle: { fontFamily: font.display, color: color.ink, fontSize: 17 },
  headerLargeTitleStyle: { fontFamily: font.display, color: color.ink },
  headerBackButtonDisplayMode: 'minimal' as const,
  contentStyle: { backgroundColor: color.bg },
};

/** Haptics: no-ops on web. */
export const haptic = {
  tap: () => Platform.OS !== 'web' && Haptics.selectionAsync(),
  impact: () => Platform.OS !== 'web' && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  success: () => Platform.OS !== 'web' && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  warning: () => Platform.OS !== 'web' && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
};

/**
 * Platform-standard destructive confirmation.
 * iOS: action sheet with a destructive button. Android: Material dialog. Web: window.confirm.
 */
export function confirmDestructive(opts: { title: string; message: string; action: string }): Promise<boolean> {
  return new Promise((resolve) => {
    if (Platform.OS === 'web') {
      resolve(globalThis.confirm?.(`${opts.title}\n\n${opts.message}`) ?? false);
      return;
    }
    if (isIOS) {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: opts.title,
          message: opts.message,
          options: [opts.action, 'Cancel'],
          destructiveButtonIndex: 0,
          cancelButtonIndex: 1,
        },
        (i) => resolve(i === 0),
      );
      return;
    }
    Alert.alert(
      opts.title,
      opts.message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: opts.action, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
