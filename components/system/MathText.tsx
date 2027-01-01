import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { SYSTEM_COLORS } from "@/constants/system-tokens";
import { convertBareLatex, latexToUnicode, parseMathSegments, parseTopLevelFraction } from "@/lib/math-text";

/** Native offline math text: √, fractions (stacked in display), x², xₙ, Greek. */
export function MathText({ text, color = SYSTEM_COLORS.text1, fontSize = 15 }: { text: string; color?: string; fontSize?: number }) {
  const segments = parseMathSegments(text);
  return (
    <View>
      {segments.map((seg, i) => {
        if (seg.type === "text") {
          return seg.value ? (
            <Text key={i} selectable style={[styles.text, { color, fontSize, lineHeight: fontSize * 1.45 }]}>
              {convertBareLatex(seg.value)}
            </Text>
          ) : null;
        }
        if (!seg.display) {
          return (
            <Text key={i} selectable style={[styles.math, { color, fontSize, lineHeight: fontSize * 1.45 }]}>
              {latexToUnicode(seg.value)}
            </Text>
          );
        }
        const frac = parseTopLevelFraction(seg.value);
        if (frac && !frac.before.trim() && !frac.after.trim()) {
          return (
            <View key={i} style={styles.fractionWrap}>
              <Text selectable style={[styles.math, { color, fontSize: fontSize + 1 }]}>{latexToUnicode(frac.num)}</Text>
              <View style={[styles.fractionBar, { backgroundColor: color }]} />
              <Text selectable style={[styles.math, { color, fontSize: fontSize + 1 }]}>{latexToUnicode(frac.den)}</Text>
            </View>
          );
        }
        return (
          <Text key={i} selectable style={[styles.math, styles.display, { color, fontSize: fontSize + 2, lineHeight: (fontSize + 2) * 1.5 }]}>
            {latexToUnicode(seg.value)}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  text: {},
  math: { fontStyle: "italic", letterSpacing: 0.2 },
  display: { textAlign: "center", paddingVertical: 6 },
  fractionWrap: { alignItems: "center", alignSelf: "center", paddingVertical: 6, minWidth: 64 },
  fractionBar: { height: 1.5, alignSelf: "stretch", marginVertical: 3, opacity: 0.85 },
});
