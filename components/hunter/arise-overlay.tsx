import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Fonts } from "@/lib/_core/theme";

type ShadowDef = {
  name: string;
  title: string;
  icon: string;
  auraColor: string;
  lore: string;
  rarity: string;
};

interface AriseOverlayProps {
  shadow: ShadowDef | null;
  visible: boolean;
  onDismiss: () => void;
}

function AuraCircle({ delay, color }: { delay: number; color: string }) {
  const scale = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0.8)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.parallel([
        Animated.timing(scale, {
          toValue: 3,
          duration: 2000,
          delay,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 2000,
          delay,
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [scale, opacity, delay]);

  return (
    <Animated.View
      style={[
        ariseStyles.auraCircle,
        {
          borderColor: color,
          transform: [{ scale }],
          opacity,
        },
      ]}
    />
  );
}

function AriseTypewriterText({
  text,
  style,
  delay = 0,
}: {
  text: string;
  style?: any;
  delay?: number;
}) {
  const [displayedText, setDisplayedText] = useState("");

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;
    let intervalId: ReturnType<typeof setInterval>;

    timeoutId = setTimeout(() => {
      let i = 0;
      intervalId = setInterval(() => {
        setDisplayedText((prev) => text.slice(0, prev.length + 1));
        i++;
        if (i >= text.length) {
          clearInterval(intervalId);
        }
      }, 40);
    }, delay);

    return () => {
      clearTimeout(timeoutId);
      clearInterval(intervalId);
    };
  }, [text, delay]);

  return <Text style={style}>{displayedText}</Text>;
}

export default function AriseOverlay({
  shadow,
  visible,
  onDismiss,
}: AriseOverlayProps) {
  const fadeIn = useRef(new Animated.Value(0)).current;
  const emojiScale = useRef(new Animated.Value(0)).current;
  const tapOpacity = useRef(new Animated.Value(0)).current;
  const [canDismiss, setCanDismiss] = useState(false);

  useEffect(() => {
    if (!visible || !shadow) {
      fadeIn.setValue(0);
      emojiScale.setValue(0);
      tapOpacity.setValue(0);
      setCanDismiss(false);
      return;
    }

    // Phase 1: Fade to black
    Animated.timing(fadeIn, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start(() => {
      // Phase 3: Shadow emoji appears (scale 0 → 1.3 → 1.0)
      Animated.sequence([
        Animated.timing(emojiScale, {
          toValue: 1.3,
          duration: 400,
          useNativeDriver: true,
        }),
        Animated.timing(emojiScale, {
          toValue: 1.0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    });

    // Phase 5: After 4 seconds → TAP TO CONTINUE fades in
    const tapTimeout = setTimeout(() => {
      setCanDismiss(true);
      Animated.loop(
        Animated.sequence([
          Animated.timing(tapOpacity, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(tapOpacity, {
            toValue: 0.3,
            duration: 800,
            useNativeDriver: true,
          }),
        ]),
      ).start();
    }, 4000);

    return () => {
      clearTimeout(tapTimeout);
    };
  }, [visible, shadow, fadeIn, emojiScale, tapOpacity]);

  if (!visible || !shadow) {
    return null;
  }

  const handleDismiss = () => {
    if (!canDismiss) return;
    Animated.timing(fadeIn, {
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        onDismiss();
      }
    });
  };

  return (
    <Pressable
      style={StyleSheet.absoluteFill}
      onPress={handleDismiss}
      disabled={!canDismiss}
    >
      <Animated.View style={[ariseStyles.container, { opacity: fadeIn }]}>
        {/* Aura circles */}
        <View style={ariseStyles.auraContainer}>
          <AuraCircle delay={0} color={shadow.auraColor} />
          <AuraCircle delay={600} color={shadow.auraColor} />
          <AuraCircle delay={1200} color={shadow.auraColor} />
        </View>

        {/* Shadow emoji */}
        <Animated.Text
          style={[
            ariseStyles.emoji,
            { transform: [{ scale: emojiScale }] },
          ]}
        >
          {shadow.icon}
        </Animated.Text>

        {/* Text lines with typewriter effect */}
        <View style={ariseStyles.textBlock}>
          <AriseTypewriterText
            text="ARISE ⚡"
            style={ariseStyles.ariseTitle}
            delay={500}
          />
          <AriseTypewriterText
            text={shadow.name.toUpperCase()}
            style={[ariseStyles.shadowName, { color: shadow.auraColor }]}
            delay={1200}
          />
          <AriseTypewriterText
            text="لقد انضم إلى جيشك أيها الصياد"
            style={ariseStyles.arabicLine}
            delay={2000}
          />
          <AriseTypewriterText
            text={shadow.lore}
            style={ariseStyles.loreLine}
            delay={2800}
          />
          <AriseTypewriterText
            text="SHADOW ARISEN SUCCESSFULLY"
            style={ariseStyles.successLine}
            delay={3400}
          />
        </View>

        {/* TAP TO CONTINUE */}
        {canDismiss && (
          <Animated.Text style={[ariseStyles.tapText, { opacity: tapOpacity }]}>
            TAP TO CONTINUE
          </Animated.Text>
        )}
      </Animated.View>
    </Pressable>
  );
}

const ariseStyles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#000000",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 99999,
    elevation: 99999,
  },
  auraContainer: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  auraCircle: {
    position: "absolute",
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 2,
  },
  emoji: {
    fontSize: 80,
    marginBottom: 24,
  },
  textBlock: {
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 32,
  },
  ariseTitle: {
    color: "#00e5ff",
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: 6,
    textAlign: "center",
    fontFamily: "Orbitron",
  },
  shadowName: {
    fontSize: 36,
    fontWeight: "900",
    letterSpacing: 4,
    textAlign: "center",
    fontFamily: "Orbitron",
  },
  arabicLine: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
    writingDirection: "rtl",
  },
  loreLine: {
    color: "#888888",
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
    writingDirection: "rtl",
    fontStyle: "italic",
  },
  successLine: {
    color: "#30d158",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 3,
    textAlign: "center",
    fontFamily: "Orbitron",
    marginTop: 8,
  },
  tapText: {
    position: "absolute",
    bottom: 80,
    color: "#6b7db3",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 3,
    fontFamily: "Orbitron",
  },
});
