import { Tabs } from 'expo-router/js-tabs';
import { CalendarDays, CircleUser, IdCard, MessageCircleQuestion } from 'lucide-react-native';
import { StyleSheet } from 'react-native';

import { color, font } from '@/theme';
import { haptic } from '@/theme/platform';

/** Platform-standard bottom tabs: icon above label, active = Lanyard Navy. */
export default function TabsLayout() {
  return (
    <Tabs
      screenListeners={{ tabPress: () => haptic.tap() }}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: color.bg },
        tabBarActiveTintColor: color.accent,
        tabBarInactiveTintColor: color.secondary,
        tabBarLabelStyle: { fontFamily: font.bodyMedium, fontSize: 11 },
        tabBarStyle: {
          backgroundColor: color.bg,
          borderTopColor: color.borderSubtle,
          borderTopWidth: StyleSheet.hairlineWidth,
        },
      }}
    >
      <Tabs.Screen
        name="(home)"
        options={{
          title: 'Events',
          tabBarIcon: ({ color: c, focused }) => <CalendarDays size={24} strokeWidth={focused ? 2 : 1.5} color={c} />,
        }}
      />
      <Tabs.Screen
        name="ask"
        options={{
          title: 'Ask',
          tabBarHideOnKeyboard: true,
          tabBarIcon: ({ color: c, focused }) => <MessageCircleQuestion size={24} strokeWidth={focused ? 2 : 1.5} color={c} />,
        }}
      />
      <Tabs.Screen
        name="badge"
        options={{
          title: 'Badge',
          tabBarIcon: ({ color: c, focused }) => <IdCard size={24} strokeWidth={focused ? 2 : 1.5} color={c} />,
        }}
      />
      <Tabs.Screen
        name="you"
        options={{
          title: 'You',
          tabBarIcon: ({ color: c, focused }) => <CircleUser size={24} strokeWidth={focused ? 2 : 1.5} color={c} />,
        }}
      />
    </Tabs>
  );
}
