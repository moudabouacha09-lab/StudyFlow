import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { SYSTEM_COLORS } from "@/constants/system-tokens";
import {
  convertBareLatex,
  latexToUnicode,
  parseMathNodes,
  parseMathSegments,
  parseTopLevelFraction,
  scriptGlyph,
  type MathNode,
} from "@/lib/math-text";

/**
 * Native offline math text: √, ¼ / stacked fractions, x², supₓ, inf with a
 * real subscript, Greek.
 *
 * Inline text + inline math flow inside ONE <Text> (nested <Text> children),
 * so a sentence never breaks word-by-word at segment boundaries. Only
 * display math ($$...$$) breaks out into its own centred block, where
 * fractions are stacked with a bar.
 */
export function MathText({ text, color = SYSTEM_COLORS.text1, fontSize = 15 }: { text: string; color?: string; fontSize?: number }) {
  const segments = parseMathSegments(text);
  const blocks: React.ReactNode[] = [];
  let inline: React.ReactNode[] = [];

  const flushInline = () => {
    if (!inline.length) return;
    blocks.push(
      <Text key={`inline-${blocks.length}`} selectable style={{ color, fontSize, lineHeight: fontSize * 1.45 }}>
        {inline}
      </Text>,
    );
    inline = [];
  };

  segments.forEach((seg, i) => {
    if (seg.type === "math" && seg.display) {
      flushInline();
      blocks.push(<DisplayMath key={`display-${i}`} value={seg.value} color={color} fontSize={fontSize + 2} />);
      return;
    }
    if (seg.type === "text") {
      if (seg.value) inline.push(convertBareLatex(seg.value));
      return;
    }
    inline.push(
      <Text key={`math-${i}`} style={styles.math}>
        {renderNodes(parseMathNodes(seg.value), fontSize, `m${i}`)}
      </Text>,
    );
  });
  flushInline();

  return <View>{blocks}</View>;
}

/** Nodes inside a <Text>: sub/sup are smaller nested text, frac is ¼-style. */
function renderNodes(nodes: MathNode[], fontSize: number, keyPrefix: string): React.ReactNode[] {
  return nodes.map((node, i) => {
    const key = `${keyPrefix}-${i}`;
    if (node.type === "text") {
      return node.operator ? (
        <Text key={key} style={styles.operator}>{node.value}</Text>
      ) : (
        node.value
      );
    }
    if (node.type === "frac") {
      // Inline: ¼ glyph, or superscript⁄subscript (²⁄₇), never (1)/(4).
      return latexToUnicode(`\\frac{${node.num}}{${node.den}}`);
    }
    // Real glyphs where they exist (², ₓ); smaller nested text only for
    // letters with no Unicode script glyph (subscript y in inf_y).
    const glyph = scriptGlyph(node.value, node.type);
    if (glyph) return glyph;
    return (
      <Text key={key} style={{ fontSize: Math.max(10, fontSize * 0.72) }}>
        {renderNodes(parseMathNodes(node.value), fontSize * 0.72, key)}
      </Text>
    );
  });
}

/** Centred display block; every top-level fraction is stacked with a bar. */
function DisplayMath({ value, color, fontSize }: { value: string; color: string; fontSize: number }) {
  const frac = parseTopLevelFraction(value);
  if (!frac) {
    return (
      <Text selectable style={[styles.math, styles.display, { color, fontSize, lineHeight: fontSize * 1.5 }]}>
        {renderNodes(parseMathNodes(value), fontSize, "display")}
      </Text>
    );
  }
  return (
    <View style={styles.displayRow}>
      {frac.before.trim() ? <DisplaySide value={frac.before} color={color} fontSize={fontSize} /> : null}
      <View style={styles.fractionWrap}>
        <Text selectable style={[styles.math, { color, fontSize }]}>
          {renderNodes(parseMathNodes(frac.num), fontSize, "num")}
        </Text>
        <View style={[styles.fractionBar, { backgroundColor: color }]} />
        <Text selectable style={[styles.math, { color, fontSize }]}>
          {renderNodes(parseMathNodes(frac.den), fontSize, "den")}
        </Text>
      </View>
      {frac.after.trim() ? <DisplaySide value={frac.after} color={color} fontSize={fontSize} /> : null}
    </View>
  );
}

function DisplaySide({ value, color, fontSize }: { value: string; color: string; fontSize: number }) {
  if (parseTopLevelFraction(value)) return <DisplayMath value={value} color={color} fontSize={fontSize} />;
  return (
    <Text selectable style={[styles.math, { color, fontSize, lineHeight: fontSize * 1.5 }]}>
      {renderNodes(parseMathNodes(value), fontSize, "side")}
    </Text>
  );
}

const styles = StyleSheet.create({
  math: { fontStyle: "italic", letterSpacing: 0.2 },
  operator: { fontStyle: "normal" },
  display: { textAlign: "center", paddingVertical: 6 },
  displayRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
  },
  fractionWrap: { alignItems: "center", paddingHorizontal: 4, minWidth: 40 },
  fractionBar: { height: 1.5, alignSelf: "stretch", marginVertical: 3, opacity: 0.85 },
});
