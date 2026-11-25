import { Fragment } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { T } from '@/components/ui';
import { color, font, space } from '@/theme';

/** Bold (**x**) inside a line. */
function inline(line: string, k: string) {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) =>
    p.startsWith('**') && p.endsWith('**') ? (
      <Text key={`${k}-${i}`} style={s.bold}>
        {p.slice(2, -2)}
      </Text>
    ) : (
      <Fragment key={`${k}-${i}`}>{p}</Fragment>
    ),
  );
}

/** Small Markdown subset for chat answers: paragraphs, bullets, numbered lists, bold. `tail` renders after the last line (cursor). */
export function Markdown({ text, tail }: { text: string; tail?: React.ReactNode }) {
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks: React.ReactNode[] = [];
  lines.forEach((raw, i) => {
    const last = i === lines.length - 1;
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const num = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (!line.trim()) {
      if (blocks.length && !last) blocks.push(<View key={`sp-${i}`} style={{ height: space.xs }} />);
      return;
    }
    if (bullet || num) {
      blocks.push(
        <View key={i} style={s.item}>
          <T variant="body" style={s.marker}>
            {bullet ? '•' : `${num![1]}.`}
          </T>
          <T variant="body" style={{ flex: 1 }}>
            {inline((bullet ? bullet[1] : num![2])!, String(i))}
            {last ? tail : null}
          </T>
        </View>,
      );
      return;
    }
    blocks.push(
      <T key={i} variant="body" selectable>
        {inline(line.replace(/^#+\s*/, ''), String(i))}
        {last ? tail : null}
      </T>,
    );
  });
  if (!blocks.length && tail) blocks.push(<T key="t" variant="body">{tail}</T>);
  return <View style={{ gap: 6 }}>{blocks}</View>;
}

const s = StyleSheet.create({
  bold: { fontFamily: font.bodyMedium, color: color.ink },
  item: { flexDirection: 'row', gap: space.sm, paddingLeft: 2 },
  marker: { width: 18, color: color.secondary },
});
