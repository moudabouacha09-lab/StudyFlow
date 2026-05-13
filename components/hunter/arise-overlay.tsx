import React, { useEffect, useRef, useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, Animated,
  Dimensions, StyleSheet
} from 'react-native';

const { width, height } = Dimensions.get('window');

interface AriseOverlayProps {
  visible: boolean;
  shadow: any | null;
  onDismiss: () => void;
}

export const AriseOverlay: React.FC<AriseOverlayProps> = ({
  visible, shadow, onDismiss
}) => {
  const [canDismiss, setCanDismiss] = useState(false);
  const [showTapHint, setShowTapHint] = useState(false);

  // Animations
  const bgOpacity = useRef(new Animated.Value(0)).current;
  const shadowScale = useRef(new Animated.Value(0)).current;
  const shadowOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const tapHintOpacity = useRef(new Animated.Value(0)).current;

  // Aura circles
  const aura1Scale = useRef(new Animated.Value(0.3)).current;
  const aura1Opacity = useRef(new Animated.Value(0)).current;
  const aura2Scale = useRef(new Animated.Value(0.3)).current;
  const aura2Opacity = useRef(new Animated.Value(0)).current;
  const aura3Scale = useRef(new Animated.Value(0.3)).current;
  const aura3Opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible || !shadow) return;

    setCanDismiss(false);
    setShowTapHint(false);

    // Reset all values
    bgOpacity.setValue(0);
    shadowScale.setValue(0);
    shadowOpacity.setValue(0);
    textOpacity.setValue(0);
    tapHintOpacity.setValue(0);
    aura1Scale.setValue(0.3);
    aura1Opacity.setValue(0);
    aura2Scale.setValue(0.3);
    aura2Opacity.setValue(0);
    aura3Scale.setValue(0.3);
    aura3Opacity.setValue(0);

    const auraColor = shadow.auraColor || '#00e5ff';

    // Sequence
    Animated.sequence([
      // 1. Fade in black bg
      Animated.timing(bgOpacity, {
        toValue: 1, duration: 400, useNativeDriver: true
      }),
      // 2. Show shadow emoji
      Animated.parallel([
        Animated.spring(shadowScale, {
          toValue: 1, friction: 4, tension: 40, useNativeDriver: true
        }),
        Animated.timing(shadowOpacity, {
          toValue: 1, duration: 300, useNativeDriver: true
        }),
      ]),
      // 3. Show text
      Animated.timing(textOpacity, {
        toValue: 1, duration: 500, delay: 200, useNativeDriver: true
      }),
    ]).start(() => {
      // After sequence: enable dismiss + show tap hint
      setTimeout(() => {
        setCanDismiss(true);
        setShowTapHint(true);
        Animated.timing(tapHintOpacity, {
          toValue: 1, duration: 500, useNativeDriver: true
        }).start();
      }, 1500);
    });

    // Aura circles looping independently
    const startAura = (
      scaleAnim: Animated.Value,
      opacityAnim: Animated.Value,
      delay: number
    ) => {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.parallel([
            Animated.timing(scaleAnim, {
              toValue: 2.5, duration: 1800, useNativeDriver: true
            }),
            Animated.sequence([
              Animated.timing(opacityAnim, {
                toValue: 0.7, duration: 300, useNativeDriver: true
              }),
              Animated.timing(opacityAnim, {
                toValue: 0, duration: 1500, useNativeDriver: true
              }),
            ]),
          ]),
          Animated.parallel([
            Animated.timing(scaleAnim, {
              toValue: 0.3, duration: 0, useNativeDriver: true
            }),
          ]),
        ])
      );
      loop.start();
      return loop;
    };

    const l1 = startAura(aura1Scale, aura1Opacity, 0);
    const l2 = startAura(aura2Scale, aura2Opacity, 600);
    const l3 = startAura(aura3Scale, aura3Opacity, 1200);

    return () => {
      l1.stop(); l2.stop(); l3.stop();
    };
  }, [visible, shadow]);

  if (!shadow) return null;

  const auraColor = shadow.auraColor || '#00e5ff';

  const handlePress = () => {
    if (!canDismiss) return;
    onDismiss();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handlePress}
    >
      <TouchableOpacity
        style={StyleSheet.absoluteFillObject}
        activeOpacity={1}
        onPress={handlePress}
      >
        <Animated.View style={[
          StyleSheet.absoluteFillObject,
          { backgroundColor: '#000000', opacity: bgOpacity,
            justifyContent: 'center', alignItems: 'center' }
        ]}>

          {/* Aura Circles */}
          {[
            { scale: aura1Scale, opacity: aura1Opacity },
            { scale: aura2Scale, opacity: aura2Opacity },
            { scale: aura3Scale, opacity: aura3Opacity },
          ].map((aura, i) => (
            <Animated.View key={i} style={{
              position: 'absolute',
              width: 160, height: 160, borderRadius: 80,
              borderWidth: 2, borderColor: auraColor,
              transform: [{ scale: aura.scale }],
              opacity: aura.opacity,
            }} />
          ))}

          {/* Shadow Emoji */}
          <Animated.Text style={{
            fontSize: 90,
            transform: [{ scale: shadowScale }],
            opacity: shadowOpacity,
            marginBottom: 24,
          }}>
            {shadow.icon}
          </Animated.Text>

          {/* Text Block */}
          <Animated.View style={{ opacity: textOpacity, alignItems: 'center', paddingHorizontal: 24 }}>
            <Text style={{
              fontFamily: 'Orbitron', fontSize: 28,
              color: '#00e5ff', letterSpacing: 6, marginBottom: 8
            }}>
              ARISE ⚡
            </Text>
            <Text style={{
              fontFamily: 'Orbitron', fontSize: 36,
              color: auraColor, letterSpacing: 4, marginBottom: 16
            }}>
              {shadow.name.toUpperCase()}
            </Text>
            <Text style={{
              fontSize: 18, color: '#ffffff', marginBottom: 8,
              textAlign: 'center'
            }}>
              لقد انضم إلى جيشك أيها الصياد
            </Text>
            <Text style={{
              fontSize: 14, color: '#aaaaaa', marginBottom: 16,
              textAlign: 'center', fontStyle: 'italic'
            }}>
              {shadow.lore}
            </Text>
            <Text style={{
              fontFamily: 'Orbitron', fontSize: 12,
              color: '#00ff88', letterSpacing: 2
            }}>
              SHADOW ARISEN SUCCESSFULLY ✓
            </Text>
          </Animated.View>

          {/* Tap Hint */}
          {showTapHint && (
            <Animated.Text style={{
              position: 'absolute', bottom: 60,
              fontFamily: 'Orbitron', fontSize: 12,
              color: '#555555', letterSpacing: 2,
              opacity: tapHintOpacity
            }}>
              TAP TO CONTINUE
            </Animated.Text>
          )}
        </Animated.View>
      </TouchableOpacity>
    </Modal>
  );
};
