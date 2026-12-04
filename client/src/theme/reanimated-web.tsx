// Web only (aliased in metro.config.js). Reanimated's web layout animations leave `position: absolute`
// on the animated view, which pulls it out of the flex layout: footers and buttons jump to the top.
// On web we drop entering/exiting/layout and keep everything else; native is unchanged.
import { forwardRef, type ComponentProps, type ComponentRef } from 'react';
import Real from 'react-native-reanimated';

export * from 'react-native-reanimated';

type ViewProps = ComponentProps<typeof Real.View>;

const View = forwardRef<ComponentRef<typeof Real.View>, ViewProps>(function WebAnimatedView(props, ref) {
  const { entering, exiting, layout, ...rest } = props;
  return <Real.View ref={ref} {...rest} />;
});

const Animated = { ...Real, View } as typeof Real;
export default Animated;
