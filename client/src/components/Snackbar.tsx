import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStore } from '@/data/store';
import { color, layout, radius, space } from '@/theme';
import { haptic } from '@/theme/platform';
import { T } from './ui';

/** Material snackbar / iOS-style toast with one optional action (Undo). Sits above the tab bar. */
export function Snackbar() {
  const { toast, dismissToast } = useStore();
  const insets = useSafeAreaInsets();
  if (!toast) return null;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]}>
      <Animated.View
        key={toast.id}
        entering={FadeInDown.duration(180)}
        exiting={FadeOutDown.duration(160)}
        style={[s.bar, { marginBottom: insets.bottom + 64 }]}
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
      >
        <T variant="body" color={color.onAccent} style={{ flex: 1 }}>
          {toast.message}
        </T>
        {toast.action ? (
          <Pressable
            onPress={() => {
              haptic.tap();
              toast.action!.onPress();
              dismissToast();
            }}
            hitSlop={12}
            accessibilityRole="button"
            style={s.action}
          >
            <T variant="label" color={color.onAccent} style={{ textDecorationLine: 'underline' }}>
              {toast.action.label}
            </T>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    marginHorizontal: layout.screenPaddingX,
    minHeight: 48,
    borderRadius: radius.card,
    backgroundColor: color.ink,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  action: { paddingHorizontal: space.md, height: 44, justifyContent: 'center' },
});
