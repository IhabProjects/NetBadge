import { router } from 'expo-router';
import { FileText, Link2, MapPin, Pencil, Trash2 } from 'lucide-react-native';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';

import { Button, ListGroup, ListRow, Pill, T } from '@/components/ui';
import { initials, normalizeLinkedIn, useProfile } from '@/data/profile';
import { color, font, layout, space } from '@/theme';
import { confirmDestructive, haptic } from '@/theme/platform';

export default function You() {
  const { profile, reset } = useProfile();
  const url = normalizeLinkedIn(profile.linkedinUrl);

  const onReset = async () => {
    const ok = await confirmDestructive({
      title: 'Delete your profile?',
      message: 'Your profile and preferences are removed from this phone. You will see onboarding again.',
      action: 'Delete profile',
    });
    if (ok) {
      haptic.warning();
      reset();
    }
  };

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      <View style={s.hero}>
        <View style={s.avatar}>
          <T style={s.avatarText}>{initials(profile.name)}</T>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="heading" style={{ fontSize: 22, lineHeight: 28 }} numberOfLines={1}>
            {profile.name || 'Your name'}
          </T>
          <T variant="meta" numberOfLines={2}>
            {profile.headline || 'Add a headline so people remember you'}
          </T>
        </View>
      </View>
      <Button
        kind="secondary"
        label="Edit profile"
        icon={<Pencil size={16} strokeWidth={1.75} color={color.ink} />}
        onPress={() => router.push('/onboarding?edit=1')}
        style={{ marginBottom: space.xl }}
      />

      <ListGroup header="Events near you" footer="Every week NetBadge looks for networking events in your city.">
        <ListRow icon={<MapPin size={20} strokeWidth={1.75} color={color.ink} />} title="City" value={profile.city || 'Not set'} chevron onPress={() => router.push('/onboarding?edit=1')} />
      </ListGroup>

      <ListGroup header="LinkedIn">
        <ListRow
          icon={<Link2 size={20} strokeWidth={1.75} color={color.ink} />}
          title={url ? url.replace('https://www.', '') : 'Not added'}
          chevron={!!url}
          onPress={url ? () => Linking.openURL(url) : () => router.push('/onboarding?edit=1')}
        />
        <ListRow
          icon={<FileText size={20} strokeWidth={1.75} color={color.ink} />}
          title={profile.linkedinPdf ? profile.linkedinPdf.name : 'No PDF imported'}
          subtitle={profile.linkedinPdf ? 'Roles and skills are read when you are online' : 'Import it to fill your role and skills'}
        />
      </ListGroup>

      <Focus title="Industry" items={profile.industries} />
      <Focus title="Looking for" items={profile.goals} />
      <Focus title="Topics" items={profile.topics} empty="None yet" />

      <ListGroup header="Privacy" footer="Conversations are deleted from the Conversations tab. This removes your profile only.">
        <ListRow icon={<Trash2 size={20} strokeWidth={1.75} color={color.ink} />} title="Delete my profile" onPress={onReset} />
      </ListGroup>
    </ScrollView>
  );
}

function Focus({ title, items, empty = 'Not set' }: { title: string; items: string[]; empty?: string }) {
  return (
    <View style={{ marginBottom: space.xl }}>
      <T variant="meta" style={s.groupHeader}>
        {title}
      </T>
      <View style={s.pills}>
        {items.length ? (
          items.map((t) => <Pill key={t} label={t} strong />)
        ) : (
          <T variant="meta" color={color.accent} onPress={() => router.push('/onboarding?edit=1')} accessibilityRole="link">
            {empty} · Add
          </T>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPaddingX, paddingTop: space.md, paddingBottom: space.xxxl },
  hero: { flexDirection: 'row', alignItems: 'center', gap: space.lg, marginBottom: space.lg },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: color.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: font.display, fontSize: 24, lineHeight: 28, color: color.onAccent },
  groupHeader: { marginLeft: space.xs, marginBottom: space.sm, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.4 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.xs },
});
