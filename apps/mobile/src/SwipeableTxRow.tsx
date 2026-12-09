import { useRef, type ReactNode } from 'react';
import { Animated, PanResponder, View } from 'react-native';

interface SwipeableTxRowProps {
  canEdit: boolean;
  onSwipeEdit: () => void;
  onSwipeDelete: () => void;
  onTriggerHaptic: () => void;
  children: ReactNode;
}

const SWIPE_THRESHOLD = 72;

/** PanResponder-powered swipe-to-edit (right) / swipe-to-delete (left) transaction row wrapper (E-11). */
export function SwipeableTxRow({
  canEdit,
  onSwipeEdit,
  onSwipeDelete,
  onTriggerHaptic,
  children,
}: SwipeableTxRowProps) {
  const translateX = useRef(new Animated.Value(0)).current;

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, gesture) =>
        Math.abs(gesture.dx) > 16 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
      onPanResponderMove: (_evt, gesture) => {
        const clamped = Math.max(-100, Math.min(canEdit ? 100 : 20, gesture.dx));
        translateX.setValue(clamped);
      },
      onPanResponderRelease: (_evt, gesture) => {
        if (gesture.dx >= SWIPE_THRESHOLD && canEdit) {
          onTriggerHaptic();
          onSwipeEdit();
        } else if (gesture.dx <= -SWIPE_THRESHOLD) {
          onTriggerHaptic();
          onSwipeDelete();
        }
        Animated.spring(translateX, {
          toValue: 0,
          useNativeDriver: true,
        }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(translateX, {
          toValue: 0,
          useNativeDriver: true,
        }).start();
      },
    }),
  ).current;

  return (
    <View style={{ overflow: 'hidden' }}>
      <Animated.View style={{ transform: [{ translateX }] }} {...panResponder.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}
