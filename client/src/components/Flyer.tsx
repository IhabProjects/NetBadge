import { Image } from 'expo-image';
import { CalendarDays } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { color } from '@/theme';

/**
 * Event flyer that always shows the whole image: the frame follows the image's real shape
 * (between square and 16:9), the flyer is drawn uncropped ("contain") over a blurred copy that
 * fills the frame. If the image fails to load, a calendar placeholder takes its place.
 */
export function Flyer({ uri, label }: { uri: string; label: string }) {
  const [ratio, setRatio] = useState(16 / 9);
  const [failed, setFailed] = useState(!uri);

  if (failed) {
    return (
      <View style={[s.frame, s.empty]} accessibilityLabel={`No flyer for ${label}`}>
        <CalendarDays size={28} strokeWidth={1.5} color={color.accent} />
      </View>
    );
  }
  return (
    <View style={[s.frame, { aspectRatio: Math.min(16 / 9, Math.max(1, ratio)) }]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={24} transition={200} accessible={false} />
      <View style={[StyleSheet.absoluteFill, s.dim]} />
      <Image
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        transition={200}
        accessibilityLabel={`Flyer for ${label}`}
        onLoad={(e) => {
          const { width, height } = e.source;
          if (width > 0 && height > 0) setRatio(width / height);
        }}
        onError={() => setFailed(true)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  frame: { width: '100%', backgroundColor: color.chip, overflow: 'hidden' },
  empty: { aspectRatio: 3.2, alignItems: 'center', justifyContent: 'center' },
  dim: { backgroundColor: 'rgba(21,26,33,0.12)' },
});
