import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { color } from '@/theme';

const MARK =
  'M 1024.63 1422.51 C 975.574 1454.34 934.17 1458.05 878.251 1458.07 L 734.037 1458.13 C 706.59 1458.15 678.32 1459.05 651.382 1453.46 C 619.701 1446.73 589.8 1433.38 563.639 1414.29 C 516.283 1379.51 481.002 1324.43 472.518 1266.11 C 468.404 1237.83 469.541 1196.23 469.433 1166.74 L 469.164 872.195 C 469.146 843.883 468.165 805.916 472.875 778.584 C 479.118 743.852 493.395 711.061 514.566 682.828 C 550.166 634.124 603.811 601.73 663.489 592.899 C 683.503 589.962 706.434 590.156 726.78 590.127 L 869.362 590.133 C 893.456 590.151 918.563 589.82 942.298 593.649 C 965.533 597.397 1005.1 611.196 1024.15 625.375 C 1054 610.069 1071.16 600.196 1105.99 594.13 C 1132.66 589.486 1153.73 590.2 1180.59 590.178 L 1264.97 590.459 C 1295.91 590.616 1346.49 589.087 1375.55 591.689 C 1391.31 593.077 1406.85 596.272 1421.88 601.211 C 1479.98 620.525 1528.07 662.05 1555.65 716.713 C 1567.59 740.684 1575.19 766.575 1578.11 793.191 C 1580.73 817.191 1579.86 848.852 1579.83 873.617 L 1579.44 1156.77 C 1579.36 1183.99 1580.61 1219.94 1578.7 1246.54 C 1577.41 1265.72 1573.68 1284.66 1567.6 1302.9 C 1541 1382.59 1467.38 1444.18 1384.16 1455.64 C 1363.08 1458.55 1341.69 1458.1 1320.46 1458.09 L 1177.62 1458.1 C 1160.34 1458.12 1141.7 1458.57 1124.59 1457.01 C 1106.91 1455.41 1089.49 1451.69 1072.69 1445.94 C 1054.85 1439.86 1041.09 1432.88 1025.33 1422.86 C 1081.6 1381.74 1115.71 1340.07 1128.2 1268.53 C 1132.63 1243.17 1130.98 1197.17 1130.99 1170 L 1130.93 872.696 C 1130.97 845.067 1132.33 806.029 1128.17 779.967 C 1122.99 745.774 1109.61 713.344 1089.17 685.446 C 1074.07 664.925 1046.83 637.356 1023.94 625.697 C 995.088 645.653 974.088 662.667 954.571 692.866 C 937.008 720.04 924.34 749.658 920.223 781.914 C 916.706 809.465 917.806 839.73 917.867 867.683 L 917.929 1161.25 C 917.918 1197.22 915.687 1243.77 922.558 1277.91 C 935.123 1340.34 971.469 1388.16 1024.63 1422.51 z';

/**
 * NBeta badge drawn in code (no generated art). Front view, lanyard, LED strip, button.
 * `recording` lights the LED Agreed Green: only pass true for the "recording, everyone agreed" state.
 */
export function BadgeArt({ width = 220, recording = false }: { width?: number; recording?: boolean }) {
  const h = width * 1.05;
  return (
    <Svg width={width} height={h} viewBox="0 0 220 231" accessibilityLabel="NBeta badge">
      {/* lanyard */}
      <Path d="M70 0 L102 92 L112 92 L88 0 Z" fill={color.accent} />
      <Path d="M150 0 L118 92 L108 92 L132 0 Z" fill={color.accent} opacity={0.88} />
      <Rect x={98} y={84} width={24} height={20} rx={4} fill={color.accent} />
      {/* soft contact shadow */}
      <Rect x={22} y={110} width={176} height={118} rx={22} fill={color.ink} opacity={0.06} />
      {/* shell */}
      <Rect x={20} y={100} width={180} height={124} rx={22} fill={color.surface} stroke={color.borderSubtle} strokeWidth={1} />
      <Rect x={96} y={96} width={28} height={12} rx={6} fill={color.surface} stroke={color.borderSubtle} strokeWidth={1} />
      <Rect x={102} y={99} width={16} height={5} rx={2.5} fill={color.accent} opacity={0.9} />
      {/* LED strip */}
      <Rect x={38} y={116} width={144} height={5} rx={2.5} fill={recording ? color.agreed : '#E7E4DF'} />
      {/* mark */}
      <G transform="translate(65.799 124.576) scale(0.04317)">
        <Path d={MARK} fill={color.ink} />
      </G>
      {/* button */}
      <Circle cx={176} cy={202} r={9} fill={color.accent} />
      <Circle cx={176} cy={202} r={9} fill="none" stroke="#000" opacity={0.08} />
    </Svg>
  );
}
