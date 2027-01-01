import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";

/**
 * Deep moving dark background, Architect section only. Two slow orbs on the
 * native driver; fully static when reduce-motion or ultra battery saver is on.
 */
export function ArchitectBackground({ reduceMotion, ultraBatterySaver }: { reduceMotion: boolean; ultraBatterySaver: boolean }) {
  const drift = useRef(new Animated.Value(0)).current;
  const still = reduceMotion || ultraBatterySaver;
  useEffect(() => {
    if (still) { drift.setValue(0); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, { toValue: 1, duration: 14000, useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0, duration: 14000, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [drift, still]);
  const orbA = { transform: [
    { translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [-40, 60] }) },
    { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [0, 90] }) },
  ] };
  const orbB = { transform: [
    { translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [50, -70] }) },
    { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [60, -30] }) },
  ] };
  return (
    <View pointerEvents="none" style={styles.root}>
      <Animated.View style={[styles.orb, styles.orbViolet, orbA]} />
      <Animated.View style={[styles.orb, styles.orbAzure, orbB]} />
      <View style={styles.veil} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, backgroundColor: "#02040A", overflow: "hidden" },
  orb: { position: "absolute", width: 340, height: 340, borderRadius: 170 },
  orbViolet: { top: -120, left: -90, backgroundColor: "rgba(139,92,246,0.20)" },
  orbAzure: { bottom: -140, right: -90, backgroundColor: "rgba(37,99,235,0.22)" },
  veil: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(2,4,10,0.55)" },
});
